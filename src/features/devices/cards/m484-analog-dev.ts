import type { M484TravelSample } from "@openmouse/keyboard-protocol/m484";

export const M484_ANALOG_KEYS = [46, 68, 69, 70] as const;
const MAX_IN_FLIGHT = 8;
const ACK_TIMEOUT_MS = 250;
const HEARTBEAT_MS = 40;
type Snapshot = { axes: [number, number]; packets: number; changes: number; maxGapMs: number; expired: boolean[] };
type Sent = { ms: number; seq: number; depths: number[]; samples: number[] };
export type M484AnalogEndpoint = { url: string; token: string };

export function m484AnalogEndpoint(input: string): M484AnalogEndpoint {
  const url = new URL(input.trim());
  if (url.origin !== "ws://127.0.0.1:8765" || url.pathname !== "/stream" || url.search
    || url.username || url.password || !/^[A-Za-z0-9_-]{32}$/.test(url.hash.slice(1))) throw new Error("Invalid bridge URL.");
  const token = url.hash.slice(1);
  url.hash = "";
  return { url: url.href, token };
}

/** Temporary development bench: bounded outstanding snapshots, latest-value
 * coalescing under backpressure, independent heartbeat and display updates.
 * The Python lease/watchdog remains the authority for neutralizing output.
 */
export class M484AnalogBench {
  private socket: WebSocket | null = null;
  private armed = false;
  private closed = false;
  private seq = 0;
  private timer: ReturnType<typeof setInterval> | undefined;
  private armTimer: ReturnType<typeof setTimeout> | undefined;
  private resolveArm: ((armed: boolean) => void) | undefined;
  private readonly pending = new Map<number, Sent>();
  private sentCounts = [0,0,0,0];
  private lastSend = -Infinity;
  private lastDisplay = -Infinity;
  private lastStatus: Snapshot | null = null;
  private readonly endpoint: M484AnalogEndpoint;
  private readonly onStatus: (value: Snapshot) => void;
  private readonly onFault: (error: unknown) => void;
  readonly depths = [0,0,0,0];
  readonly counts = [0,0,0,0];
  readonly events: { ms: number; index: number; steps: number }[] = [];
  readonly exchanges: { ms: number; rttMs: number; seq: number; depths: number[]; axes: [number,number]; expired: boolean[] }[] = [];
  readonly started = performance.now();
  dropped = 0;
  exchangeDropped = 0;
  maxInFlight = 0;
  backpressureSamples = 0;
  constructor(endpoint: M484AnalogEndpoint, onStatus: (value: Snapshot) => void, onFault: (error: unknown) => void) {
    this.endpoint = endpoint; this.onStatus = onStatus; this.onFault = onFault;
  }
  arm(): Promise<boolean> {
    if (this.closed || this.socket) return Promise.resolve(false);
    return new Promise(resolve => {
      this.resolveArm = resolve;
      try {
        const ws = new WebSocket(this.endpoint.url);
        this.socket = ws;
        this.armTimer = setTimeout(()=>this.fail(new Error("Bridge arm timed out.")),2000);
        ws.onopen = () => {
          if (this.closed) return;
          try { ws.send(JSON.stringify({kind:"arm",token:this.endpoint.token,maximum:40,top:3,bottom:3})); }
          catch(error) { this.fail(error); }
        };
        ws.onmessage = event => {
          if (this.closed) return;
          try {
            const message = JSON.parse(event.data as string);
            if (!this.armed) {
              if (message.kind !== "armed") throw new Error("Invalid bridge handshake.");
              clearTimeout(this.armTimer);
              this.armed = true;
              this.timer = setInterval(()=>this.tick(),10);
              this.resolveArm?.(true);
              this.resolveArm = undefined;
              this.flush(true);
              return;
            }
            this.ack(message);
          } catch(error) { this.fail(error); }
        };
        ws.onerror = () => this.fail(new Error("Bridge socket error."));
        ws.onclose = () => this.fail(new Error("Bridge socket closed."));
      } catch(error) { this.fail(error); }
    });
  }
  observe(sample: M484TravelSample): void {
    if (this.closed) return;
    const i = M484_ANALOG_KEYS.findIndex(index=>index===sample.index);
    if(i<0 || !Number.isInteger(sample.steps) || sample.steps<0 || sample.steps>40) return;
    this.depths[i]=sample.steps; this.counts[i]++;
    if(this.events.length<100000) this.events.push({ms:performance.now()-this.started,index:sample.index,steps:sample.steps});
    else this.dropped++;
    if (this.pending.size >= MAX_IN_FLIGHT) this.backpressureSamples++;
    this.flush();
  }
  private tick(): void {
    if (this.closed) return;
    const now = performance.now();
    const oldest = this.pending.values().next().value;
    if (oldest && now-oldest.ms > ACK_TIMEOUT_MS) {
      this.fail(new Error("Bridge acknowledgement timed out."));
      return;
    }
    this.flush(now-this.lastSend >= HEARTBEAT_MS);
    if (this.lastStatus && now-this.lastDisplay >= 100) {
      this.lastDisplay = now;
      this.onStatus(this.lastStatus);
    }
  }
  private flush(force = false): void {
    if(this.closed || !this.armed || this.socket?.readyState !== WebSocket.OPEN || this.pending.size >= MAX_IN_FLIGHT) return;
    if(!force && this.counts.every((v,i)=>v===this.sentCounts[i])) return;
    const snapshot: Sent = {ms:performance.now(),seq:++this.seq,depths:[...this.depths],samples:[...this.counts]};
    this.pending.set(snapshot.seq,snapshot);
    this.maxInFlight = Math.max(this.maxInFlight,this.pending.size);
    this.sentCounts=snapshot.samples;
    this.lastSend=snapshot.ms;
    try {
      this.socket.send(JSON.stringify({kind:"update",seq:snapshot.seq,depths:snapshot.depths,samples:snapshot.samples}));
    } catch(error) { this.fail(error); }
  }
  private ack(message: Snapshot & {kind:string;seq:number}): void {
    const sent=this.pending.get(message.seq);
    if(message.kind!=="ack" || !sent || this.pending.keys().next().value!==message.seq
      || !Array.isArray(message.axes)||message.axes.length!==2||!message.axes.every(v=>Number.isInteger(v)&&Math.abs(v)<=32767)
      || !Array.isArray(message.expired)||message.expired.length!==4||!message.expired.every(v=>typeof v==="boolean")
      || !Number.isInteger(message.packets)||!Number.isInteger(message.changes)||!Number.isFinite(message.maxGapMs)) throw new Error("Invalid bridge acknowledgement.");
    this.pending.delete(message.seq);
    const now=performance.now();
    if(this.exchanges.length<50000) this.exchanges.push({ms:sent.ms-this.started,rttMs:now-sent.ms,seq:sent.seq,depths:sent.depths,axes:message.axes,expired:message.expired});
    else this.exchangeDropped++;
    this.lastStatus=message;
    // Do not wait for a React paint or a timer to send newer samples.
    this.flush();
  }
  private fail(error: unknown): void {
    if(this.closed)return;
    this.close();
    this.onFault(error);
  }
  close(): void {
    if(this.closed)return;
    this.closed=true;
    clearTimeout(this.armTimer);
    clearInterval(this.timer);
    this.resolveArm?.(false);
    this.resolveArm=undefined;
    const ws=this.socket;this.socket=null;
    // Connection loss also releases the lease. A stopped stream never reconnects.
    if(ws?.readyState===WebSocket.OPEN) {
      try { ws.send(JSON.stringify({kind:"stop"})); } catch { /* watchdog is independent */ }
    }
    if(ws && ws.readyState<WebSocket.CLOSING)ws.close();
  }
  report() {
    return {format:"m484-analog-openmouse-bench-v2",transport:"websocket",durationMs:performance.now()-this.started,counts:[...this.counts],events:this.events.slice(),dropped:this.dropped,bridge:this.exchanges.slice(),bridgeDropped:this.exchangeDropped,maxInFlight:this.maxInFlight,backpressureSamples:this.backpressureSamples,unacknowledged:this.pending.size,deadZonesSteps:{top:3,bottom:3}};
  }
}
