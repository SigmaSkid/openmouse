import {
  identifyUltimateBtDevice, ULTIMATE_BT_CONFIG_PID, ULTIMATE_BT_VENDOR_ID,
  ULTIMATE_BT_RUMBLE_KNOCK, buildUltimateBtExitRequest, UltimateBtSession,
  type UltimateBtHidTransport, type UltimateBtTransportKind,
} from "@openmouse/controller-protocol/8bitdo";

const delay = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
type Haptic = { playEffect(type: "dual-rumble", options: {duration:number;startDelay:number;strongMagnitude:number;weakMagnitude:number}): Promise<unknown>; reset(): Promise<unknown> };
export function gamepadKind(pad: Gamepad): UltimateBtTransportKind | undefined {
  const match = /^(.*?)\s*\((?:STANDARD GAMEPAD\s+)?Vendor:\s*2dc8\s+Product:\s*3106\)$/i.exec(pad.id);
  return match ? identifyUltimateBtDevice(0x2dc8, 0x3106, match[1])?.transport : undefined;
}
function actuator(pad: Gamepad): Haptic | undefined {
  return (pad as unknown as {vibrationActuator?: Haptic}).vibrationActuator;
}
export function supportedPads(): Gamepad[] {
  return Array.from(navigator.getGamepads?.() ?? []).filter((p): p is Gamepad => !!p?.connected && !!gamepadKind(p) && !!actuator(p)?.playEffect);
}
function reportExists(collections: readonly HIDCollectionInfo[], direction: "inputReports" | "outputReports", id: number): boolean {
  return collections.some(c => c[direction]?.some(r => r.reportId === id) || reportExists(c.children ?? [], direction, id));
}
export function configurationKind(device: HIDDevice): UltimateBtTransportKind | undefined {
  const identity = identifyUltimateBtDevice(device.vendorId, device.productId, device.productName);
  return identity?.mode === "config" && reportExists(device.collections,"inputReports",2) &&
    reportExists(device.collections,"outputReports",129) ? identity.transport : undefined;
}
export async function grantedConfigurations(hid: HID, kind?: UltimateBtTransportKind): Promise<HIDDevice[]> {
  return (await hid.getDevices()).filter(d => !!configurationKind(d) && (!kind || configurationKind(d) === kind));
}
export async function chooseConfiguration(hid: HID, kind?: UltimateBtTransportKind): Promise<HIDDevice | undefined> {
  const selected = (await hid.requestDevice({filters:[{vendorId:ULTIMATE_BT_VENDOR_ID,productId:ULTIMATE_BT_CONFIG_PID}]}))
    .filter(d => !!configurationKind(d) && (!kind || configurationKind(d) === kind));
  if (selected.length > 1) throw Error("Select exactly one Ultimate Bluetooth configuration interface.");
  return selected[0];
}
/** Explicitly initiated normal-mode transition. No Bridge, no USB detach. */
export async function enterConfiguration(pad: Gamepad, hid: HID, cancelled: () => boolean): Promise<void> {
  const haptic = actuator(pad);
  if (!haptic) throw Error("Gamepad rumble unavailable.");
  const kind = gamepadKind(pad);
  const present = () => supportedPads().some(p => p.index===pad.index && p.id===pad.id);
  const effects: Promise<unknown>[] = [];
  let stopped = false;
  try {
    for (const [strong,weak] of ULTIMATE_BT_RUMBLE_KNOCK.slice(0,4)) {
      if (cancelled() || document.hidden || !document.hasFocus() || !present()) throw Error("Controller disconnected or page lost focus during mode switching.");
      effects.push(haptic.playEffect("dual-rumble",{duration:1000,startDelay:0,strongMagnitude:strong*256/65535,weakMagnitude:weak*256/65535}).catch(()=>undefined));
      await delay(16);
    }
    effects.push(haptic.reset().catch(()=>undefined)); stopped=true;
  } finally { if (!stopped) void haptic.reset().catch(()=>undefined); }
  await Promise.race([Promise.all(effects),delay(1500)]);
  const deadline=performance.now()+6500;
  while (performance.now()<deadline && !cancelled()) {
    if ((await grantedConfigurations(hid,kind)).length) return;
    if (Array.from(navigator.getGamepads()).some(p=>p?.connected && /Vendor:\s*2dc8\s+Product:\s*6007\)/i.test(p.id) &&
      (kind==="receiver"?/Ultimate Wireless Controller/i:/Ultimate Controller/i).test(p.id))) return;
    await delay(100);
  }
  if (cancelled()) throw Error("Connection cancelled.");
  if (present()) throw Error("Mode switch did not complete. Try connecting again.");
}
export interface BrowserTransport extends UltimateBtHidTransport { close(reason: string): void }
export function createTransport(device: HIDDevice, log: (event:string,detail?:object)=>void): BrowserTransport {
  let dead=false;
  let pending: {accepts:(bytes:Uint8Array)=>boolean; resolve:(bytes:Uint8Array)=>void; reject:(error:Error)=>void} | undefined;
  const hex=(data:Uint8Array)=>Array.from(data,b=>b.toString(16).padStart(2,"0")).join("");
  const onReport=(event:HIDInputReportEvent)=>{
    if (!pending || event.reportId!==2 || event.data.byteLength!==63) return;
    const raw=new Uint8Array(64); raw[0]=2;
    raw.set(new Uint8Array(event.data.buffer,event.data.byteOffset,event.data.byteLength),1);
    log("hid_in",{hex:hex(raw)});
    try { if(pending.accepts(raw)) pending.resolve(raw); }
    catch(error) { pending?.reject(error instanceof Error?error:new Error(String(error))); }
  };
  function close(reason:string):void { dead=true; pending?.reject(Error(reason)); device.removeEventListener("inputreport",onReport); }
  device.addEventListener("inputreport",onReport);
  function send(report:Uint8Array):Promise<void> {
    if(dead||!device.opened||report.length!==64||report[0]!==0x81) return Promise.reject(Error("HID closed or invalid report."));
    log("hid_out",{hex:hex(report)});
    return device.sendReport(report[0],report.slice(1));
  }
  function exchange(report:Uint8Array,accepts:(bytes:Uint8Array)=>boolean,timeoutMs:number):Promise<Uint8Array>{
    if(dead||pending)return Promise.reject(Error("HID closed or busy."));
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{log("hid_timeout",{timeoutMs});close("HID exchange timed out; reopen device.");},timeoutMs);
      pending={accepts,resolve:bytes=>{clearTimeout(timer);pending=undefined;resolve(bytes);},reject:error=>{clearTimeout(timer);pending=undefined;reject(error);}};
      const request=pending;
      void Promise.resolve().then(()=>send(report)).catch(error=>{if(pending===request)request.reject(error instanceof Error?error:Error(String(error)));});
    });
  }
  return {send,exchange,close};
}
export function exitImmediately(device: HIDDevice | undefined,transport:BrowserTransport|undefined,unsafe:boolean):void {
  transport?.close("Page is leaving");
  if(unsafe||!device?.opened)return;
  const report=buildUltimateBtExitRequest();
  try{void device.sendReport(report[0],report.slice(1)).catch(()=>undefined);}catch{/* Best effort only. */}
}
export async function exitConfiguration(device:HIDDevice,session:UltimateBtSession,transport:BrowserTransport):Promise<void>{
  try{await session.exit();}
  catch(error){
    if(!device.opened)throw error;
    const report=buildUltimateBtExitRequest();
    await device.sendReport(report[0],report.slice(1));
  }finally{
    transport.close("Configuration session closed");
    if(device.opened)await device.close().catch(()=>undefined);
  }
}
