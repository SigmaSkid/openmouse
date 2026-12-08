import { useEffect, useState, type ReactNode } from "react";
import { Gamepad2 } from "lucide-react";
import {
  ULTIMATE_BT_PHYSICAL_BUTTONS, ULTIMATE_BT_BASIC_OUTPUT_CODES, ULTIMATE_BT_FEATURE_BITS, ULTIMATE_BT_PROFILE_ENABLED,
  editUltimateBtProfiles, parseUltimateBtConfiguration, type UltimateBtProfileEdit, type UltimateBtBasicOutput,
  type UltimateBtFeature, type UltimateBtMacro, type UltimateBtRawRange,
} from "@openmouse/controller-protocol/8bitdo";
import { OptionMenu, Segmented, SwitchRow } from "../../shared/ui";
import { ultimateWorkspace as workspace } from "./ultimate-bt-workspace";
import { supportedPads } from "./ultimate-bt-connection";
import "./controller-page.css";
const sides=["left","right"] as const;
const outputLabels:Partial<Record<UltimateBtBasicOutput,string>>={none:"Disabled",plus:"Start",minus:"Back",L:"LB",R:"RB",ZL:"LT",ZR:"RT",L3:"LS click",R3:"RS click"};
const outputs=(Object.keys(ULTIMATE_BT_BASIC_OUTPUT_CODES) as UltimateBtBasicOutput[]).map(value=>({value,label:outputLabels[value]??value}));
const featureLabels:Record<UltimateBtFeature,string>={invertLeftX:"Invert left stick X",invertLeftY:"Invert left stick Y",invertRightX:"Invert right stick X",invertRightY:"Invert right stick Y",swapSticks:"Swap sticks",swapTriggers:"Swap triggers",swapLeftStickDpad:"Swap left stick / D-pad",fourWayDpad:"Four-way D-pad"};
const features=Object.keys(ULTIMATE_BT_FEATURE_BITS) as UltimateBtFeature[];
const hex=(n:number)=>"0x"+n.toString(16).padStart(8,"0");
const physicalLabels:Partial<Record<UltimateBtBasicOutput,string>>={A:"Physical A (right)",B:"Physical B (bottom)",X:"Physical X (top)",Y:"Physical Y (left)"};
const macroSteps=outputs.filter(o=>ULTIMATE_BT_BASIC_OUTPUT_CODES[o.value]<=0xffff).map(o=>({value:ULTIMATE_BT_BASIC_OUTPUT_CODES[o.value] as number,label:o.value==="none"?"Neutral":physicalLabels[o.value]??o.value}));
const macroTriggers=[...macroSteps.filter(o=>o.value!==0),{value:0x02000000,label:"Paddle raw 0x02000000"},{value:0x04000000,label:"Paddle raw 0x04000000"}];
type Profile=ReturnType<typeof parseUltimateBtConfiguration>["profiles"][number];
function Card({title,children}:{title:string;children:ReactNode}):ReactNode{return <article className="setting-card"><div className="setting-heading"><h2>{title}</h2></div>{children}</article>;}
function RangeEditor({label,value,max,disabled,onChange}:{label:string;value:UltimateBtRawRange;max:number;disabled:boolean;onChange:(value:UltimateBtRawRange)=>void}):ReactNode{
  return <div className="om-controller-range"><span>{label}</span>{(["start","end"] as const).map(key=><label key={key}>{key}<input type="number" min={0} max={max} step={1} value={value[key]} disabled={disabled}
    onChange={e=>{const n=e.currentTarget.valueAsNumber;const next={...value,[key]:n};if(Number.isInteger(n)&&next.start>=0&&next.end<=max&&next.start<next.end)onChange(next);else e.currentTarget.value=String(value[key]);}}/></label>)}</div>;
}
function MacroEditor({profile,disabled,change}:{profile:Profile;disabled:boolean;change:(index:0|1|2|3,value:UltimateBtMacro|null)=>void}):ReactNode{
  const valid=profile.macros.every((m,i)=>m.valid&&((m.trigger!==0)===(i<profile.macroCount))&&(m.trigger!==0||m.stepCount===0));
  return <><p className="setting-note">Experimental. Physical trigger codes, raw timing values. Macro execution is not yet verified.</p>{profile.macros.map((m,i)=>{
    const index=i as 0|1|2|3,active=m.trigger!==0;
    const safe=valid&&(!active||macroTriggers.some(x=>x.value===m.trigger)&&m.steps.every(s=>s.digitalJoy===0&&macroSteps.some(x=>x.value===s.keyMask)));
    const locked=disabled||!safe;
    const update=(patch:Partial<UltimateBtMacro>)=>change(index,{trigger:m.trigger,steps:m.steps,...patch});
    return <div className="om-controller-macro" key={i}><strong>Macro {i+1}</strong>{!safe?<p className="setting-note">Unrecognized or analog macro · read-only ({hex(m.trigger)})</p>:!active?<button className="om-btn" disabled={locked||i!==profile.macroCount} onClick={()=>change(index,{trigger:0x2000,steps:[{timingIndex:500,keyMask:0x200,digitalJoy:0},{timingIndex:500,keyMask:0,digitalJoy:0},{timingIndex:500,keyMask:0x100,digitalJoy:0},{timingIndex:500,keyMask:0,digitalJoy:0}]})}>Add macro</button>:<>
      <OptionMenu ariaLabel="Physical trigger" options={macroTriggers} value={m.trigger} disabled={locked} onChange={trigger=>update({trigger})}/>
      {m.steps.map((step,n)=><div className="om-controller-macro-step" key={n}><span>{n+1}</span><OptionMenu ariaLabel={"Step "+(n+1)} options={macroSteps} value={step.keyMask} disabled={locked} onChange={keyMask=>update({steps:m.steps.map((s,k)=>k===n?{...s,keyMask}:s)})}/>
        <label>Raw duration <input type="number" min={0} max={65535} value={step.timingIndex} disabled={locked} onChange={e=>{const timingIndex=e.currentTarget.valueAsNumber;if(Number.isInteger(timingIndex)&&timingIndex>=0&&timingIndex<=65535)update({steps:m.steps.map((s,k)=>k===n?{...s,timingIndex}:s)});else e.currentTarget.value=String(step.timingIndex);}}/></label>
        <button className="om-btn" disabled={locked||m.steps.length<=1} onClick={()=>update({steps:m.steps.filter((_,k)=>k!==n)})}>Remove step</button></div>)}
      <div className="om-controller-actions"><button className="om-btn" disabled={locked||m.steps.length>=18} onClick={()=>update({steps:[...m.steps,{timingIndex:500,keyMask:0,digitalJoy:0}]})}>Add step</button><button className="om-btn" disabled={locked||i!==profile.macroCount-1} onClick={()=>change(index,null)}>Remove macro</button></div>
    </>}</div>;
  })}</>;
}
export function ControllerPage({onActiveChange,onConnectionChange,visible}:{onActiveChange:(active:boolean)=>void;onConnectionChange:(connected:boolean)=>void;visible:boolean}):ReactNode{
  const [state,setState]=useState(workspace.state);
  const [slot,setSlot]=useState(0);
  const [edits,setEdits]=useState<UltimateBtProfileEdit[]>([]);
  const [error,setError]=useState("");
  useEffect(()=>{workspace.initialize();setState(workspace.state);return workspace.subscribe(()=>setState(workspace.state));},[]);
  useEffect(()=>{onActiveChange(state.active);},[state.active,onActiveChange]);
  useEffect(()=>{onConnectionChange(!!state.snapshot);},[state.snapshot,onConnectionChange]);
  useEffect(()=>{
    if(!visible){void workspace.stopTest();return;}
    // Chromium exposes gamepads only after physical input. Poll silently
    // while this workspace is visible; no permanent discovery prompt.
    let frame=0;
    const poll=()=>{try{supportedPads();}catch{/* Connect reports unsupported browsers. */}frame=requestAnimationFrame(poll);};
    frame=requestAnimationFrame(poll);
    return()=>cancelAnimationFrame(frame);
  },[visible]);
  useEffect(()=>{setEdits([]);setError("");setSlot(state.snapshot?.activeProfile??0);},[state.snapshot]);
  const snapshot=state.snapshot;
  let preview=snapshot;
  if(snapshot&&edits.length)try{preview=parseUltimateBtConfiguration(editUltimateBtProfiles(snapshot.raw,edits));}catch{/* Stage rejects invalid edits. */}
  const p=preview?.profiles[slot];
  const locked=state.busy||state.testing||!workspace.writable()||p?.state!=="enabled";
  const available=(key:keyof Profile["sectionFlags"])=>!locked&&p?.sectionFlags[key]===ULTIMATE_BT_PROFILE_ENABLED;
  function stage(patch:Partial<UltimateBtProfileEdit>){
    if(!snapshot||locked)return;
    const old=edits.find(e=>e.profile===slot)??{profile:slot};
    const next={...old,...patch,profile:slot};
    const list=[...edits.filter(e=>e.profile!==slot),next];
    try{
      const bytes=editUltimateBtProfiles(snapshot.raw,list);
      setEdits(bytes.every((b,i)=>b===snapshot.raw[i])?[]:list);setError("");
    }catch(e){setError(String(e));}
  }
  const staged=edits.find(e=>e.profile===slot);
  const discard=()=>{setEdits([]);setError("");};
  const confirmDiscard=()=>!edits.length||confirm("Discard unapplied controller changes?");
  function apply(){
    if(!snapshot||!edits.length||locked)return;
    if(!confirm("Save the backup and apply changes to the controller? Keep OpenMouse open and the controller connected."))return;
    workspace.downloadBackup();
    if(!confirm("Confirm the backup was saved before writing. Experimental features may not behave as intended."))return;
    void workspace.apply(edits);
  }
  const sample=state.sample;
  return <div className="om-page om-controller-page">
    <header className="om-page-head"><div><h1>8BitDo Ultimate Bluetooth</h1><p className="om-meta">Controller · native WebHID</p></div></header>
    <Card title="8BitDo Ultimate Bluetooth">
      <div className="om-controller-device"><Gamepad2 size={40} strokeWidth={1.5}/><div><strong>Original first-generation Ultimate Bluetooth</strong><p className="om-meta">USB / 2.4 GHz{state.version?" · "+state.version.target+" firmware "+(state.version.firmware/100).toFixed(2):""}</p></div></div>
      <div className="om-controller-actions">
        <button className="om-btn is-primary" disabled={state.busy||state.active} onClick={()=>void workspace.connect()}>Connect controller</button>
        {state.choosing?<button className="om-btn" disabled={state.busy} onClick={()=>void workspace.authorize()}>Choose configuration device</button>:null}
        <button className="om-btn" disabled={state.busy||!state.active} onClick={()=>{if(confirmDiscard()){discard();void workspace.disconnect();}}}>Disconnect &amp; return to gamepad</button>
        <button className="om-btn" disabled={state.busy||(state.active&&!state.choosing)} onClick={()=>void workspace.recover()}>Recover gamepad mode</button>
      </div>
      <p role="status" className="setting-note">{state.status}</p>
      {state.active?<p className="om-controller-warning"><strong>Configuration mode:</strong> normal gamepad input is unavailable. Disconnect before closing or reloading OpenMouse. Automatic cleanup is not guaranteed.</p>:null}
      {state.uncertain?<p className="om-controller-warning">Write state uncertain. Disconnect, reconnect and inspect the backup before writing again.</p>:null}
    </Card>
    {snapshot&&p?<><Card title="Profiles"><Segmented ariaLabel="Profile" value={slot} disabled={state.busy} options={snapshot.profiles.map((profile,i)=>({value:i,label:(profile.name||"Profile "+(i+1))+(snapshot.activeProfile===i?" •":"")+(profile.state!=="enabled"?" ("+profile.state+")":"")}))} onChange={setSlot}/>
      <p className="setting-note">The dot identifies the active device slot. Selecting a tab only changes the profile being edited.</p>
      <label className="om-controller-field">Profile name (experimental)<input key={slot+":"+String(snapshot.profiles[slot].name)} defaultValue={p.name??""} maxLength={31} disabled={locked} onBlur={e=>{if(e.currentTarget.value!==(p.name??""))stage({name:e.currentTarget.value});}}/></label>
      <OptionMenu ariaLabel="Copy ordinary settings from profile" value={null} disabled={locked} options={snapshot.profiles.flatMap((source,i)=>i!==slot&&source.state==="enabled"?[{value:i,label:"Copy from profile "+(i+1)}]:[])} onChange={copyFrom=>stage({copyFrom})}/>
    </Card>
    <Card title="Button mappings"><div className="om-controller-grid">{ULTIMATE_BT_PHYSICAL_BUTTONS.map((button,i)=>{
      const known=outputs.find(o=>ULTIMATE_BT_BASIC_OUTPUT_CODES[o.value]===p.mappings[i]);
      return <label className="om-controller-field" key={button}>{button}<OptionMenu ariaLabel={button+" output"} value={known?.value??null} options={outputs} disabled={!available("mapping")} onChange={value=>stage({mappings:{...staged?.mappings,[button]:value}})}/>{!known?<small>Preserving {hex(p.mappings[i])}</small>:null}</label>;
    })}</div></Card>
    <div className="om-controller-grid two">
      <Card title="Vibration">{sides.map(side=><label className="om-controller-field" key={side}>{side} motor<OptionMenu ariaLabel={side+" motor"} options={Array.from({length:6},(_,value)=>({value,label:value+" / 5 ("+value*20+"%)"}))} value={Math.abs(p.vibration[side]*5-Math.round(p.vibration[side]*5))<1e-5?Math.round(p.vibration[side]*5):null} disabled={!available("vibration")} onChange={value=>stage({vibration:{...staged?.vibration,[side]:value}})}/></label>)}</Card>
      <Card title="Special features">{features.map(feature=><SwitchRow key={feature} label={featureLabels[feature]} value={!!(p.featureBits&ULTIMATE_BT_FEATURE_BITS[feature])} disabled={!available("features")} onChange={value=>stage({features:{...staged?.features,[feature]:value}})}/>)}<p className="setting-note">Experimental. Deadzone bypass not yet exposed.</p></Card>
      {(["sticks","triggers"] as const).map(section=><Card key={section} title={section==="sticks"?"Stick ranges":"Trigger ranges"}>{sides.map(side=><RangeEditor key={side} label={side} value={p[section][side]} max={section==="sticks"?128:255} disabled={!available(section)} onChange={value=>stage({[section]:{...staged?.[section],[side]:value}})}/>)}</Card>)}
    </div>
    <Card title="Digital macros"><MacroEditor profile={p} disabled={!available("macros")} change={(index,value)=>stage({macros:{...staged?.macros,[index]:value}})}/></Card>
    <Card title="Live diagnostics"><button className="om-btn" disabled={state.busy||state.uncertain} onClick={workspace.toggleTest}>{state.testing?"Stop live test":"Start live test"}</button>
      {sample?<><div className="om-controller-grid two">{sides.map(side=>{const stick=side==="left"?sample.leftStick:sample.rightStick;const trigger=side==="left"?sample.leftTrigger:sample.rightTrigger;return <div key={side}><div className="om-controller-stick"><i style={{left:(5+90*stick.x/255)+"%",top:(5+90*stick.y/255)+"%"}}/></div><p>{side}: X {stick.x} / Y {stick.y}</p><label>Trigger {trigger}<progress max={255} value={trigger}/></label></div>;})}</div><p>Buttons {hex(sample.buttonMask)} · P1 {sample.p1?"on":"off"} · P2 {sample.p2?"on":"off"}</p><p className="setting-note">Battery candidate: {sample.reportedBatteryPercent??sample.receiverBatteryCandidatePercent??"unavailable"}{sample.reportedBatteryPercent!==undefined||sample.receiverBatteryCandidatePercent!==undefined?"% (unverified)":""}</p></>:null}
    </Card>
    <div className="setting-card om-controller-save"><div className="om-controller-actions"><strong>{edits.length?edits.length+" modified profile(s)":"No pending changes"}</strong><button className="om-btn" disabled={state.busy||state.testing||state.uncertain} onClick={()=>{if(confirmDiscard())void workspace.reload();}}>Read again</button><button className="om-btn" disabled={state.busy||!edits.length} onClick={discard}>Discard</button><button className="om-btn" disabled={state.busy} onClick={()=>workspace.downloadBackup()}>Download backup</button><button className="om-btn is-primary" disabled={locked||!edits.length} onClick={apply}>Apply</button></div>{error?<p role="alert" className="om-controller-warning">{error}</p>:null}</div>
    </>:null}
    <button className="om-btn" onClick={workspace.downloadLog}>Download controller protocol log</button>
  </div>;
}
