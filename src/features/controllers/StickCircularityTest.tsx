import { useEffect, useRef, useState, type ReactNode } from "react";
import type { ultimateWorkspace } from "./ultimate-bt-workspace";
import { CIRCULARITY_SECTORS, newCircularity, recordCircularity, circularityStats, normalizeDiagnosticAxis } from "./circularity";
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
    <dl className="om-controller-circularity-stats">
      {([
        ["Average error",stats.errorPercent,"Mean absolute radial deviation from the unit circle"],
        ["Overshoot",stats.overshootPercent,"Mean positive radial excess across all sectors"],
        ["Undershoot",stats.undershootPercent,"Mean radial deficit across all sectors"],
        ["Clamped error",stats.clampedErrorPercent,"Error after limiting each vector to unit length"],
        ["Normalized error",stats.normalizedErrorPercent,"Shape error after dividing every radius by the same mean radius"],
      ] as const).map(([label,value,hint])=><div key={label} title={hint}><dt>{label}</dt><dd>{value===null?"—":value.toFixed(2)+"%"}</dd></div>)}
    </dl>
    <div className="om-controller-subhead"><span className="om-meta">Coverage</span><output>{stats.covered}/{CIRCULARITY_SECTORS}</output></div>
    <progress max={CIRCULARITY_SECTORS} value={stats.covered} aria-label={label+" angular coverage"}/>
    <small className="setting-note">X {stick.x.toFixed(3)} · Y {stick.y.toFixed(3)}</small>
  </div>;
}
type Sample = NonNullable<typeof ultimateWorkspace.state.sample>;
export function StickCircularityTest({ sample, testing }: { sample?: Sample; testing: boolean }): ReactNode {
  const [sticks,setSticks]=useState<Stick[]>([fresh(),fresh()]);
  const data=useRef<Stick[]>([fresh(),fresh()]);
  const lastSample=useRef<Sample | undefined>(undefined);
  useEffect(()=>{
    // Each HID response is a distinct sample. Do not accumulate the last
    // stopped sample again on start, reset, or unrelated state changes.
    if(!sample || lastSample.current===sample)return;
    lastSample.current=sample;
    const axes=[sample.leftStick,sample.rightStick];
    for(let i=0;i<2;i++){
      const x=normalizeDiagnosticAxis(axes[i].x),y=normalizeDiagnosticAxis(axes[i].y);
      if(!Number.isFinite(x)||!Number.isFinite(y))continue;
      data.current[i].x=x;data.current[i].y=y;
      if(testing)recordCircularity(data.current[i].bins,x,y);
    }
    setSticks(data.current.map(s=>({...s,bins:s.bins.slice()})));
  },[sample,testing]);
  function reset(){
    // Keep the live cursor, clearing only the accumulated trace.
    data.current=data.current.map(s=>({...s,bins:newCircularity()}));
    setSticks(data.current.map(s=>({...s,bins:s.bins.slice()})));
  }
  return <>
    <div className="om-controller-subhead"><strong>Stick circularity</strong>
      <button type="button" className="om-btn is-ghost is-sm" onClick={reset}>Reset trace</button>
    </div>
    <p className="setting-note">Start the live test and rotate each stick slowly along its outer gate. All 72 sectors must be sampled for a final score.</p>
    <div className="om-controller-grid">{sticks.map((stick,i)=><StickPlot key={i} label={i===0?"Left stick":"Right stick"} stick={stick}/>)}</div>
    <small className="setting-note">Overshoot and undershoot split the original average error. Clamped error models radial saturation; normalized error removes overall scale using one mean-radius factor per stick. Neither changes the controller. Uses configuration-mode 8-bit diagnostic reports, not normal game output. Amber rays differ by more than 5% before normalization.</small>
  </>;
}
