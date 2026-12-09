import { useEffect, useRef, useState, type ReactNode } from "react";
import { gamepadKind } from "./ultimate-bt-connection";
import { CIRCULARITY_SECTORS, newCircularity, recordCircularity, circularityStats } from "./circularity";
type Stick = { x: number; y: number; bins: number[] };
const fresh = (): Stick => ({ x: 0, y: 0, bins: newCircularity() });
function StickPlot({ label, stick }: { label: string; stick: Stick }): ReactNode {
  const stats = circularityStats(stick.bins);
  const center=100, scale=65;
  return <div className="om-controller-live">
    <strong>{label}</strong>
    <svg viewBox="0 0 200 200" className="om-controller-circularity-plot" role="img"
      aria-label={label + ": " + Math.round(stats.coverage * 100) + "% coverage"}>
      <rect x={center-scale} y={center-scale} width={scale*2} height={scale*2} fill="var(--well)" stroke="var(--line-1)" />
      <path d="M8 100H192 M100 8V192" fill="none" stroke="var(--line-2)" />
      <circle cx={center} cy={center} r={scale} fill="none" stroke="var(--text-3)" strokeDasharray="3 3" />
      {stick.bins.map((radius,i)=>{
        if(radius<0)return null;
        const angle=(i+.5)*2*Math.PI/CIRCULARITY_SECTORS;
        const x=center+scale*radius*Math.cos(angle),y=center+scale*radius*Math.sin(angle);
        return <line key={i} x1={center} y1={center} x2={x} y2={y} stroke={Math.abs(radius-1)>.05?"var(--warn)":"var(--accent)"} strokeWidth="2" opacity=".8"/>;
      })}
      <circle cx={center+scale*stick.x} cy={center+scale*stick.y} r="4" fill="var(--text-1)" stroke="var(--well)" />
    </svg>
    <div className="om-controller-subhead"><span className="om-meta">Average error</span><strong>{stats.errorPercent===null?"—":stats.errorPercent.toFixed(2)+"%"}</strong></div>
    <div className="om-controller-subhead"><span className="om-meta">Coverage</span><output>{stats.covered}/{CIRCULARITY_SECTORS}</output></div>
    <progress max={CIRCULARITY_SECTORS} value={stats.covered} aria-label={label+" angular coverage"}/>
    <small className="setting-note">X {stick.x.toFixed(3)} · Y {stick.y.toFixed(3)}</small>
  </div>;
}
export function StickCircularityTest(): ReactNode {
  const [running,setRunning]=useState(false);
  const [connected,setConnected]=useState(false);
  const [message,setMessage]=useState("Waiting for standard gamepad input.");
  const [sticks,setSticks]=useState<Stick[]>([fresh(),fresh()]);
  const data=useRef<Stick[]>([fresh(),fresh()]);
  const identity=useRef<string|null>(null);
  useEffect(()=>{
    let frame=0,lastPaint=0;
    function poll(time:number){
      if(!document.hidden){
        try {
          const pads=Array.from(navigator.getGamepads?.()??[]).filter((pad):pad is Gamepad=>!!pad?.connected&&!!gamepadKind(pad));
          const pad=pads.length===1&&pads[0].mapping==="standard"&&pads[0].axes.length>=4?pads[0]:undefined;
          setConnected(!!pad);
          if(!pad){
            if(running){setRunning(false);identity.current=null;}
            setMessage(pads.length>1?"Connect only one supported controller.":pads.length===1?"Standard four-axis mapping required.":"No normal-mode controller detected.");
          }else{
            const id=pad.index+":"+pad.id;
            if(running&&identity.current!==null&&identity.current!==id){setRunning(false);identity.current=null;}
            else {
              if(running)identity.current=id;
              for(let i=0;i<2;i++){
                const x=pad.axes[i*2],y=pad.axes[i*2+1];
                if(!Number.isFinite(x)||!Number.isFinite(y))continue;
                data.current[i].x=x;data.current[i].y=y;
                if(running)recordCircularity(data.current[i].bins,x,y);
              }
            }
            setMessage("Standard Gamepad API · normal gamepad output");
          }
          if(time-lastPaint>=33){lastPaint=time;setSticks(data.current.map(s=>({...s,bins:s.bins.slice()})));}
        }catch{setConnected(false);setRunning(false);setMessage("Gamepad API unavailable.");}
      } else if(running){setRunning(false);identity.current=null;}
      frame=requestAnimationFrame(poll);
    }
    frame=requestAnimationFrame(poll);
    return()=>cancelAnimationFrame(frame);
  },[running]);
  function reset(){identity.current=null;data.current=[fresh(),fresh()];setSticks(data.current.map(s=>({...s,bins:s.bins.slice()})));}
  return <>
    <p className="setting-note">Rotate each stick slowly along its outer gate in both directions. The dashed circle is the ideal unit radius; amber rays differ by more than 5%. A score requires all 72 angular sectors.</p>
    <div className="om-controller-grid">{sticks.map((stick,i)=><StickPlot key={i} label={i===0?"Left stick":"Right stick"} stick={stick}/>)}</div>
    <div className="om-controller-actions">
      <button type="button" className="om-btn is-primary" disabled={!connected} onClick={()=>{if(running)setRunning(false);else{reset();setRunning(true);}}}>{running?"Stop test":"Start test"}</button>
      <button type="button" className="om-btn" disabled={running} onClick={reset}>Reset</button>
      <span className="om-meta" role="status">{message}</span>
    </div>
    <small className="setting-note">Mean absolute radial error from the unit circle, using the largest observed radius in each sector. Browser sampling and firmware settings affect the result. Not a raw Hall sensor measurement.</small>
  </>;
}
