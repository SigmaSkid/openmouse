import { useEffect, useState, type ReactNode } from "react";
import { REDRAGON_K721WRB_LAYOUT } from "@openmouse/keyboard-protocol/redragon";
import { configureM484AnalogFromPanel } from "../../device/controller";
import { displayText, t } from "../../i18n/index";
import type { InterfaceLocale } from "../settings/interface-preferences";
import { bridgeM484AnalogStatus, type BridgeM484AnalogConfig, type BridgeM484AnalogStatus } from "./bridge";

const directions = ["kb.m484.analogUp", "kb.m484.analogLeft", "kb.m484.analogDown", "kb.m484.analogRight"] as const;
const keys = REDRAGON_K721WRB_LAYOUT.keys.filter(key=>key.shape==="key");

export function M484AnalogConfigCard({locale}:{locale:InterfaceLocale}):ReactNode {
  const [status,setStatus]=useState<BridgeM484AnalogStatus|null>(null);
  const [draft,setDraft]=useState<BridgeM484AnalogConfig|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState<string|null>(null);
  useEffect(()=>{
    if(busy)return;
    const controller=new AbortController();
    let pending=false;
    const refresh=async()=>{
      if(pending||controller.signal.aborted)return;
      pending=true;
      try {
        const next=await bridgeM484AnalogStatus(controller.signal);
        if(!controller.signal.aborted){setStatus(next);setDraft(old=>old??next.config);}
      } catch {
        if(!controller.signal.aborted)setStatus(null);
      } finally {pending=false;}
    };
    void refresh();
    const timer=window.setInterval(()=>void refresh(),1000);
    return ()=>{controller.abort();window.clearInterval(timer);};
  },[busy]);
  const active=!!(status?.running||status?.starting||status?.config.enabled);
  const valid=!!draft&&new Set(draft.keys).size===4&&draft.topSteps+draft.bottomSteps<40
    && Number.isInteger(draft.topSteps)&&draft.topSteps>=0&&draft.topSteps<=20
    && Number.isInteger(draft.bottomSteps)&&draft.bottomSteps>=0&&draft.bottomSteps<=20
    && Number.isFinite(draft.exponent)&&draft.exponent>=.25&&draft.exponent<=4;
  const configure=async(enabled:boolean)=>{
    if(!status||!draft||busy||(enabled&&!valid))return;
    setBusy(true);setError(null);
    try {
      const next=await configureM484AnalogFromPanel({...(enabled?draft:status.config),enabled});
      setStatus(next);setDraft(next.config);
    } catch (cause) {setError(cause instanceof Error?cause.message:t(locale,"kb.m484.analogError"));}
    finally {setBusy(false);}
  };
  const mm=new Intl.NumberFormat(locale,{style:"unit",unit:"millimeter",maximumFractionDigits:1,minimumFractionDigits:1});
  return <section className="games-section" aria-labelledby="m484-native-analog-heading">
    <article className="setting-card">
      <div className="setting-heading"><h2 id="m484-native-analog-heading">{t(locale,"kb.m484.analogTitle")}</h2></div>
      <p className="setting-note">{t(locale,"kb.m484.analogHint")}</p>
      {!status||!draft ? <p className="setting-note">{t(locale,"kb.m484.analogUnavailable")}</p> : <>
        <p role="status">{t(locale,status.starting?"kb.m484.analogStarting":status.running?"kb.m484.analogRunning":"kb.m484.analogStopped")}</p>
        <div className="keyboard-fields">
          {directions.map((label,i)=><label key={label}>
            {t(locale,label)}
            <select disabled={active||busy} value={draft.keys[i]} onChange={event=>{
              const key=Number(event.currentTarget.value);
              setDraft(old=>{if(!old)return old;const next=[...old.keys] as BridgeM484AnalogConfig["keys"];next[i]=key;return {...old,keys:next};});
            }}>
              {keys.map(key=><option key={key.index} value={key.index} disabled={draft.keys.some((other,j)=>i!==j&&other===key.index)}>{displayText(locale,key.label)}</option>)}
            </select>
          </label>)}
          <label>{t(locale,"kb.m484.analogTop")}: {mm.format(draft.topSteps*.1)}
            <input type="range" min={0} max={Math.min(20,39-draft.bottomSteps)} step={1} value={draft.topSteps} disabled={active||busy}
              onChange={event=>{const value=Number(event.currentTarget.value);setDraft(old=>old?{...old,topSteps:value}:old);}} />
          </label>
          <label>{t(locale,"kb.m484.analogBottom")}: {mm.format(draft.bottomSteps*.1)}
            <input type="range" min={0} max={Math.min(20,39-draft.topSteps)} step={1} value={draft.bottomSteps} disabled={active||busy}
              onChange={event=>{const value=Number(event.currentTarget.value);setDraft(old=>old?{...old,bottomSteps:value}:old);}} />
          </label>
          <label>{t(locale,"kb.m484.analogCurve")}: {new Intl.NumberFormat(locale,{maximumFractionDigits:2}).format(draft.exponent)}
            <input type="range" min={.25} max={4} step={.25} value={draft.exponent} disabled={active||busy}
              onChange={event=>{const value=Number(event.currentTarget.value);setDraft(old=>old?{...old,exponent:value}:old);}} />
          </label>
          <p className="setting-note">{t(locale,"kb.m484.analogCurveHint")}</p>
        </div>
        <p className="setting-note">{t(locale,"kb.m484.analogAxes")}: {status.axes.join(" / ")} · {t(locale,"kb.m484.analogSamples")}: {status.samples.reduce((a,b)=>a+b,0)} · {t(locale,"kb.m484.analogHeartbeats")}: {status.heartbeats}</p>
        {status.expired.some(Boolean)&&active?<p role="alert" className="setting-note">{t(locale,"kb.m484.analogStale")}</p>:null}
        <div className="keyboard-selection-actions">
          <button type="button" className="om-btn is-primary" disabled={busy||active||!valid} onClick={()=>void configure(true)}>{t(locale,"hw.start")}</button>
          <button type="button" className="om-btn" disabled={busy||!active} onClick={()=>void configure(false)}>{t(locale,"map.stop")}</button>
        </div>
      </>}
      {error||status?.error?<p role="alert" className="setting-note">{displayText(locale,error??status?.error??"")}</p>:null}
    </article>
  </section>;
}
