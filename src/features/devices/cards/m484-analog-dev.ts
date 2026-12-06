import type { M484TravelSample } from "@openmouse/keyboard-protocol/m484";

export const M484_ANALOG_KEYS = [46, 68, 69, 70] as const;
type Snapshot = { axes: [number, number]; packets: number; changes: number; maxGapMs: number; expired: boolean[] };
type Post = (path: string, body: object, keepalive?: boolean) => Promise<unknown>;

export function m484AnalogToken(input: string): string {
  const url = new URL(input.trim());
  if (url.origin !== "http://127.0.0.1:8765" || url.pathname !== "/" || url.search
    || !/^[A-Za-z0-9_-]{32}$/.test(url.hash.slice(1))) throw new Error("Invalid bridge URL.");
  return url.hash.slice(1);
}

export function m484AnalogPost(token: string): Post {
  return async (path, body, keepalive = false) => {
    const response = await fetch("/__m484_analog" + path, {
      method: "POST", headers: { "Content-Type": "application/json", "X-M484-Token": token },
      body: JSON.stringify(body), keepalive, cache: "no-store",
      signal: AbortSignal.timeout(1000),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(typeof data.error === "string" ? data.error : "Bridge request failed.");
    return data;
  };
}

/** Temporary development bench: latest samples, one request in flight, heartbeat.
 * The Python lease/watchdog remains the authority for neutralizing output.
 */
export class M484AnalogBench {
  private readonly post: Post;
  private readonly onStatus: (value: Snapshot) => void;
  private readonly onFault: (error: unknown) => void;
  private lease: string | null = null;
  private closed = false;
  private busy = false;
  private seq = 0;
  private timer: ReturnType<typeof setInterval> | undefined;
  readonly depths = [0,0,0,0];
  readonly counts = [0,0,0,0];
  readonly events: { ms: number; index: number; steps: number }[] = [];
  readonly exchanges: { ms: number; rttMs: number; seq: number; depths: number[]; axes: [number,number]; expired: boolean[] }[] = [];
  readonly started = performance.now();
  dropped = 0;
  exchangeDropped = 0;
  constructor(post: Post, onStatus: (value: Snapshot) => void, onFault: (error: unknown) => void) {
    this.post = post; this.onStatus = onStatus; this.onFault = onFault;
  }
  async arm(): Promise<boolean> {
    const data = await this.post("/arm", { maximum:40, top:3, bottom:3 }) as { lease?: string };
    if (typeof data.lease !== "string" || !data.lease) throw new Error("Invalid bridge lease.");
    if (this.closed) { await this.post("/stop",{lease:data.lease},true).catch(()=>undefined); return false; }
    this.lease = data.lease;
    this.timer = setInterval(()=>this.flush(),40);
    this.flush();
    return true;
  }
  observe(sample: M484TravelSample): void {
    if (this.closed) return;
    const i = M484_ANALOG_KEYS.findIndex(index=>index===sample.index);
    if(i<0 || !Number.isInteger(sample.steps) || sample.steps<0 || sample.steps>40) return;
    this.depths[i]=sample.steps; this.counts[i]++;
    if(this.events.length<100000) this.events.push({ms:performance.now()-this.started,index:sample.index,steps:sample.steps});
    else this.dropped++;
    this.flush();
  }
  private flush(): void {
    if(this.closed || !this.lease || this.busy) return;
    this.busy=true;
    const ms=performance.now();
    const snapshot={lease:this.lease,seq:++this.seq,depths:[...this.depths],samples:[...this.counts]};
    void this.post("/update",snapshot).then(raw=>{
      if(this.closed) return;
      const result=raw as Snapshot;
      if(!Array.isArray(result.axes)||result.axes.length!==2||!Array.isArray(result.expired)) throw new Error("Invalid bridge response.");
      if(this.exchanges.length<50000) this.exchanges.push({ms:ms-this.started,rttMs:performance.now()-ms,seq:snapshot.seq,depths:snapshot.depths,axes:result.axes,expired:result.expired});
      else this.exchangeDropped++;
      this.onStatus(result);
    }).catch(error=>{
      if(!this.closed){this.close();this.onFault(error);}
    }).finally(()=>{
      this.busy=false;
      if(!this.closed&&this.counts.some((v,i)=>v!==snapshot.samples[i])) this.flush();
    });
  }
  close(): void {
    if(this.closed)return;
    this.closed=true;
    clearInterval(this.timer);
    const lease=this.lease;this.lease=null;
    if(lease)void this.post("/stop",{lease},true).catch(()=>undefined);
  }
  report() {
    return {format:"m484-analog-openmouse-bench-v1",durationMs:performance.now()-this.started,counts:[...this.counts],events:this.events.slice(),dropped:this.dropped,bridge:this.exchanges.slice(),bridgeDropped:this.exchangeDropped,deadZonesSteps:{top:3,bottom:3}};
  }
}
