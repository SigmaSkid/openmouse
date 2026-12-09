import {
  UltimateBtSession, editUltimateBtProfiles, parseUltimateBtConfiguration,
  type UltimateBtProfileEdit, type UltimateBtTransportKind,
} from "@openmouse/controller-protocol/8bitdo";
import { nativeControllerHid } from "./native-hid";
import { readBackups, saveBackup } from "./config-backups";
import { configurationKind, grantedConfigurations, chooseConfiguration, enterConfiguration, supportedPads, gamepadKind, createTransport, exitImmediately, exitConfiguration, type BrowserTransport } from "./ultimate-bt-connection";
type Config=ReturnType<typeof parseUltimateBtConfiguration>;
type Sample=Awaited<ReturnType<UltimateBtSession["readDiagnostics"]>>;
type Version=Awaited<ReturnType<UltimateBtSession["identify"]>>;
type LogEntry={t:number;event:string}&Record<string,unknown>;
export interface WorkspaceState {
  busy:boolean; active:boolean; choosing:boolean; uncertain:boolean; testing:boolean;
  status:string; snapshot?:Config; version?:Version; kind?:UltimateBtTransportKind; sample?:Sample; batteryPercent?:number;
}
const pause=(ms:number)=>new Promise<void>(resolve=>setTimeout(resolve,ms));
const eq=(a:Uint8Array,b:Uint8Array)=>a.length===b.length&&a.every((v,i)=>v===b[i]);
class UltimateWorkspace {
  state:WorkspaceState={busy:false,active:false,choosing:false,uncertain:false,testing:false,status:"Connect the original Ultimate Bluetooth via USB or 2.4 GHz."};
  private listeners=new Set<()=>void>();
  private device?:HIDDevice;
  private session?:UltimateBtSession;
  private transport?:BrowserTransport;
  private testTask?:Promise<void>;
  private leaving=false;
  private writeInFlight=false;
  private records:LogEntry[]=[];
  private initialized=false;
  private batteryTimer?:ReturnType<typeof setTimeout>;
  subscribe=(listener:()=>void)=>{this.listeners.add(listener);return()=>{this.listeners.delete(listener);};};
  private set(patch:Partial<WorkspaceState>){this.state={...this.state,...patch};for(const listener of this.listeners)listener();}
  private log=(event:string,detail:object={})=>{this.records.push({t:performance.now(),event,...detail});if(this.records.length>20000)this.records.shift();};
  initialize(){
    if(this.initialized)return;
    this.initialized=true;
    const hid=nativeControllerHid();
    hid?.addEventListener("disconnect",event=>{
      if(event.device!==this.device)return;
      this.clear();this.set({status:"Configuration interface disconnected."});
    });
    window.addEventListener("beforeunload",event=>{
      if(this.state.active||this.state.busy){event.preventDefault();event.returnValue="";}
    });
    window.addEventListener("pagehide",()=>{
      this.leaving=true;
      this.cancelBatteryTimer();
      this.set({testing:false});
      exitImmediately(this.device,this.transport,this.writeInFlight||this.state.uncertain);
    });
    window.addEventListener("pageshow",event=>{if(event.persisted&&this.leaving)location.reload();});
    this.log("environment",{webhid:!!hid,gamepad:!!navigator.getGamepads,secure:isSecureContext});
  }
  private clear(){
    this.cancelBatteryTimer();
    this.transport?.close("Session ended");
    this.transport=this.session=this.device=undefined;
    this.set({active:false,choosing:false,uncertain:false,testing:false,snapshot:undefined,version:undefined,kind:undefined,sample:undefined,batteryPercent:undefined});
  }
  private async run(action:()=>Promise<void>){
    if(this.state.busy||this.leaving)return;
    this.set({busy:true});
    try{await action();}
    catch(error){this.log("error",{message:String(error)});this.set({status:String(error)});}
    finally{this.set({busy:false});}
  }
  connect=()=>this.run(async()=>{
    const hid=nativeControllerHid();
    if(!hid||!navigator.getGamepads)throw Error("Native Chromium WebHID and Gamepad API are required.");
    if(this.session||this.state.choosing)return;
    const existing=await grantedConfigurations(hid);
    const pads=supportedPads();
    if(existing.length===1&&pads.length===0){await this.open(existing[0]);return;}
    if(existing.length>0){this.set({active:true,choosing:true,kind:undefined,status:"Choose the existing configuration interface."});return;}
    if(pads.length!==1){
      this.set({status:pads.length?"Disconnect other supported Ultimate Bluetooth controllers first.":"Controller not detected yet. Press a button or move a stick, then retry."});
      return;
    }
    if(!confirm("Enter configuration mode?\n\nYour controller will be unavailable for normal gamepad use until you exit configuration mode.\n\nDisconnect before closing or reloading OpenMouse. Leaving without disconnecting may leave it stuck until recovery or a power cycle."))return;
    const kind=gamepadKind(pads[0]);
    this.set({active:true,kind,status:"Switching controller to configuration mode…"});
    this.log("knock_start",{kind,id:pads[0].id});
    try{await enterConfiguration(pads[0],hid,()=>this.leaving);}
    catch(error){this.set({choosing:true});throw error;}
    const found=await grantedConfigurations(hid,kind);
    if(found.length===1){await this.open(found[0]);return;}
    this.set({choosing:true,status:"Choose the controller configuration interface."});
  });
  authorize=()=>this.run(async()=>{
    const hid=nativeControllerHid();if(!hid)throw Error("Native WebHID unavailable.");
    const device=await chooseConfiguration(hid,this.state.kind);
    if(device)await this.open(device);
  });
  private async open(device:HIDDevice,read=true){
    const kind=configurationKind(device);
    if(!kind||this.leaving)throw Error("Unexpected configuration interface.");
    await device.open();
    if(this.leaving){exitImmediately(device,undefined,false);throw Error("Page is leaving.");}
    this.device=device;this.transport=createTransport(device,this.log);
    const session=new UltimateBtSession(this.transport,kind);this.session=session;
    this.set({active:true,choosing:false,kind,uncertain:false,snapshot:undefined,status:"Reading controller configuration…"});
    if(!read)return;
    const version=await session.identify();
    if(this.session!==session)throw Error("Controller disconnected.");
    this.set({version});
    await this.read();
    if(this.session===session){await this.readBattery(session);this.scheduleBattery();}
  }
  private async read(){
    const session=this.session;if(!session)throw Error("No configuration session.");
    const snapshot=await session.readConfiguration({extended:session.kind==="wired",receiverWindowsInit:session.kind==="receiver"});
    if(this.session!==session)throw Error("Controller disconnected.");
    this.set({snapshot,status:"Configuration loaded."});
    this.log("configuration",{size:snapshot.raw.length,mode:snapshot.gamepadMode,active:snapshot.activeProfile});
  }
  private batteryValue(sample:Sample):number|undefined {
    // Limit interpretations to the firmware versions actually investigated.
    const {kind,version}=this.state;
    const value=kind==="wired"&&version?.firmware===111?sample.reportedBatteryPercent:
      kind==="receiver"&&version?.firmware===104?sample.receiverBatteryCandidatePercent:undefined;
    return value!==undefined&&Number.isInteger(value)&&value>=0&&value<=100?value:undefined;
  }
  private async readBattery(session:UltimateBtSession){
    if(this.session!==session||this.leaving||this.state.uncertain)return;
    try{
      const sample=await session.readDiagnostics();
      if(this.session!==session)return;
      this.set({batteryPercent:this.batteryValue(sample)});
    }catch(error){
      if(this.session!==session)return;
      // A transport timeout can invalidate the HID handle. Surface this
      // rather than continuing automatic reads or reporting stale battery.
      this.log("battery_read_error",{message:String(error)});
      this.set({batteryPercent:undefined,status:"Battery read failed; reconnect if configuration commands fail."});
      this.cancelBatteryTimer();
    }
  }
  private cancelBatteryTimer(){if(this.batteryTimer!==undefined){clearTimeout(this.batteryTimer);this.batteryTimer=undefined;}}
  private scheduleBattery(){
    this.cancelBatteryTimer();
    if(!this.session||this.leaving||this.state.uncertain||this.state.batteryPercent===undefined)return;
    this.batteryTimer=setTimeout(()=>{
      this.batteryTimer=undefined;
      const session=this.session;
      if(!session||this.leaving||this.state.uncertain)return;
      if(this.state.busy||this.state.testing||document.hidden){this.scheduleBattery();return;}
      void this.run(async()=>{await this.readBattery(session);if(this.session===session)this.scheduleBattery();});
    },60000);
  }
  reload=()=>this.run(async()=>{
    await this.stopTest();await this.read();
    const session=this.session;if(session){await this.readBattery(session);this.scheduleBattery();}
  });
  writable(){return !!this.session&&!!this.state.snapshot&&!this.state.uncertain&&this.state.snapshot.gamepadMode===3&&
    this.state.version?.firmware===(this.session.kind==="wired"?111:104);}
  apply=(edits:readonly UltimateBtProfileEdit[])=>this.run(async()=>{
    await this.stopTest();
    const session=this.session,baseline=this.state.snapshot;
    if(!session||!baseline||!this.writable())throw Error("Configuration is not writable.");
    const expected=editUltimateBtProfiles(baseline.raw,edits);
    if(eq(baseline.raw,expected))return;
    // Persist the pre-write bytes before issuing any staging or commit
    // command. No forced download or modal for an ordinary Apply.
    try{
      const saved=saveBackup(localStorage,session.kind,this.state.version!.firmware,baseline.raw);
      this.log("automatic_backup",{savedAt:saved.savedAt,size:saved.bytes.length});
    }catch(error){
      throw Error("Automatic backup failed; no settings written. Check browser storage and retry.",{cause:error});
    }
    this.writeInFlight=true;this.set({status:"Writing and verifying configuration…"});this.log("write_start",{edits});
    try{
      const updated=await session.writeProfileEdits(baseline.raw,edits);
      if(this.session!==session||!eq(expected,updated.raw))throw Error("Committed record differs.");
      this.set({snapshot:updated,status:"Saved and verified."});this.log("write_verified");
    }catch(error){if(this.session===session)this.set({uncertain:true});throw error;}
    finally{this.writeInFlight=false;}
  });
  previewVibration=(side:"left"|"right",level:number)=>this.run(async()=>{
    const session=this.session;
    if(!session||!this.writable()||this.state.testing)throw Error("Vibration preview unavailable.");
    this.log("vibration_preview",{side,level});
    await session.previewVibration(side==="left"?level:0,side==="right"?level:0);
  });
  private async finishExit(){
    const session=this.session,device=this.device,transport=this.transport;
    if(!session||!device||!transport){this.clear();this.set({status:"Use Recover gamepad mode if the controller is still in configuration mode."});return;}
    const kind=session.kind;
    try{await exitConfiguration(device,session,transport);}
    finally{if(this.device===device)this.clear();}
    const deadline=performance.now()+4000;
    while(performance.now()<deadline&&!this.leaving){
      if(supportedPads().some(p=>gamepadKind(p)===kind)){this.set({status:"Controller returned to normal gamepad mode."});return;}
      await pause(100);
    }
    this.set({status:"Exit sent. Test gamepad input; use recovery if needed."});
  }
  disconnect=()=>this.run(async()=>{await this.stopTest();await this.finishExit();});
  recover=()=>this.run(async()=>{
    if(this.session)throw Error("Disconnect the current session first.");
    const hid=nativeControllerHid();if(!hid)throw Error("Native WebHID unavailable.");
    const device=await chooseConfiguration(hid);
    if(device){await this.open(device,false);await this.finishExit();}
  });
  async stopTest(){this.set({testing:false});await this.testTask;}
  toggleTest=()=>{
    if(this.state.testing){void this.stopTest();return;}
    if(this.state.busy||this.state.uncertain||this.testTask||!this.session)return;
    const session=this.session;
    this.set({testing:true});
    this.testTask=(async()=>{
      try{while(this.state.testing&&this.session===session&&!document.hidden&&!this.leaving){
        const sample=await session.readDiagnostics();
        if(this.state.testing&&this.session===session)this.set({sample,batteryPercent:this.batteryValue(sample)});
        await pause(35);
      }}catch(error){this.set({status:String(error)});this.log("diagnostic_error",{message:String(error)});}
      finally{this.testTask=undefined;this.set({testing:false});}
    })();
  };
  downloadBackup(){const snapshot=this.state.snapshot;if(snapshot)this.download(new Blob([Uint8Array.from(snapshot.raw)],{type:"application/octet-stream"}),"ultimate-bt-backup-"+Date.now()+".bin");}
  downloadPreviousBackup=()=>{
    try{
      const kind=this.state.kind;if(!kind)throw Error("No controller connection.");
      const entry=readBackups(localStorage,kind)[0];if(!entry)throw Error("No automatic backup saved yet for this connection type.");
      this.download(new Blob([Uint8Array.from(entry.bytes)],{type:"application/octet-stream"}),"ultimate-bt-"+kind+"-before-"+entry.savedAt+".bin");
    }catch(error){this.set({status:String(error)});}
  };
  downloadLog=()=>this.download(new Blob([JSON.stringify(this.records,null,2)],{type:"application/json"}),"ultimate-bt-"+Date.now()+".json");
  private download(blob:Blob,name:string){const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
}
export const ultimateWorkspace=new UltimateWorkspace();
