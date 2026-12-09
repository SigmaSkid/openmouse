import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Activity, AlertTriangle, BarChart3, ChevronRight, Gamepad2, Gauge, Keyboard, Layers, PenLine, Settings2, SlidersHorizontal, Trash2, Usb, Vibrate, type LucideIcon } from "lucide-react";
import {
  ULTIMATE_BT_PHYSICAL_BUTTONS, ULTIMATE_BT_BASIC_OUTPUT_CODES, ULTIMATE_BT_FEATURE_BITS, ULTIMATE_BT_PROFILE_ENABLED,
  ULTIMATE_BT_MAPPING_OUTPUT_CODES, isUltimateBtMappingOutputAllowed, type UltimateBtMappingOutput,
  editUltimateBtProfiles, parseUltimateBtConfiguration, type UltimateBtProfileEdit, type UltimateBtBasicOutput,
  type UltimateBtFeature, type UltimateBtMacro, type UltimateBtRawRange, type UltimateBtPhysicalButton,
  ULTIMATE_BT_MACRO_DIRECTIONS, isUltimateBtMacroStepSupported, type UltimateBtMacroStep,
} from "@openmouse/controller-protocol/8bitdo";
import { OptionMenu, Segmented, StepperSlider, SwitchRow } from "../../shared/ui";
import { formatRangePercent, parseRangePercent } from "./range-percent";
import { ultimateWorkspace as workspace } from "./ultimate-bt-workspace";
import { StickCircularityTest } from "./StickCircularityTest";
import "./controller-page.css";

const SIDES = ["left", "right"] as const;
const OUTPUT_LABELS: Partial<Record<UltimateBtBasicOutput, string>> = {
  none: "Disabled", plus: "Start", minus: "Back", L: "LB", R: "RB", ZL: "LT", ZR: "RT",
  L3: "Left stick click", R3: "Right stick click", up: "D-pad up", down: "D-pad down",
  left: "D-pad left", right: "D-pad right", menu: "Menu", home: "Home",
};
const OUTPUTS = (Object.keys(ULTIMATE_BT_BASIC_OUTPUT_CODES) as UltimateBtBasicOutput[])
  .map(value => ({ value, label: OUTPUT_LABELS[value] ?? value }));
function mappingOptions(button: UltimateBtPhysicalButton) {
  const labels: Partial<Record<UltimateBtMappingOutput, string>> = { ...OUTPUT_LABELS, turbo: "Turbo modifier", autoTurbo: "Auto-turbo modifier" };
  return (Object.keys(ULTIMATE_BT_MAPPING_OUTPUT_CODES) as UltimateBtMappingOutput[])
    .filter(value => isUltimateBtMappingOutputAllowed(button, value))
    .map(value => ({value, label: labels[value] ?? value}));
}
const FEATURE_LABELS: Record<UltimateBtFeature, string> = {
  invertLeftX: "Invert X axis", invertLeftY: "Invert Y axis", invertRightX: "Invert X axis", invertRightY: "Invert Y axis",
  swapSticks: "Swap left and right sticks", swapTriggers: "Swap left and right triggers",
  swapLeftStickDpad: "Swap left stick and D-pad", disableDeadzone: "Disable deadzone", fourWayDpad: "Four-way D-pad",
};
const PHYSICAL_LABELS: Partial<Record<UltimateBtPhysicalButton, string>> = {
  A: "A (right)", B: "B (bottom)", X: "X (top)", Y: "Y (left)",
  L: "L", R: "R", ZL: "L2", ZR: "R2",
  L3: "Left stick click", R3: "Right stick click", minus: "Minus", plus: "Plus",
  star: "Star", home: "Home", up: "Up", down: "Down", left: "Left", right: "Right",
  P1: "P1 · rear paddle", P2: "P2 · rear paddle",
};
const BUTTON_GROUPS: readonly { label: string; buttons: readonly UltimateBtPhysicalButton[] }[] = [
  { label: "Rear paddles", buttons: ["P1", "P2"] },
  { label: "Face buttons", buttons: ["A", "B", "X", "Y"] },
  { label: "Shoulders & triggers", buttons: ["L", "R", "ZL", "ZR"] },
  { label: "Stick clicks", buttons: ["L3", "R3"] },
  { label: "D-pad", buttons: ["up", "down", "left", "right"] },
  { label: "System buttons", buttons: ["minus", "plus", "star", "home"] },
];
const MACRO_STEPS = OUTPUTS.filter(o => ULTIMATE_BT_BASIC_OUTPUT_CODES[o.value] <= 0xffff)
  .map(o => ({ value: ULTIMATE_BT_BASIC_OUTPUT_CODES[o.value] as number,
    label: o.value === "none" ? "Neutral / release" : PHYSICAL_LABELS[o.value as UltimateBtPhysicalButton] ?? o.value }));
const MACRO_TRIGGERS = [...MACRO_STEPS.filter(o => o.value !== 0),
  { value: 0x02000000, label: "Rear paddle · raw 0x02000000" },
  { value: 0x04000000, label: "Rear paddle · raw 0x04000000" }];
const TABS = [
  { id: "overview", label: "Overview", icon: Gauge },
  { id: "performance", label: "Performance", icon: BarChart3 },
  { id: "buttons", label: "Buttons", icon: Gamepad2 },
  { id: "macro", label: "Macro", icon: Keyboard },
  { id: "advanced", label: "Advanced", icon: Settings2 },
  { id: "profiles", label: "Profiles", icon: Layers },
] as const;
type Tab = typeof TABS[number]["id"];
type Config = ReturnType<typeof parseUltimateBtConfiguration>;
type Profile = Config["profiles"][number];
const hex = (n: number) => "0x" + n.toString(16).padStart(8, "0");
const percent = formatRangePercent;
const sameBytes = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((byte, i) => byte === b[i]);
const titleCase = (s: string) => s[0].toUpperCase() + s.slice(1);

function Card({ title, icon: Icon, children, staged = false, extra }: {
  title: string; icon: LucideIcon; children: ReactNode; staged?: boolean; extra?: ReactNode;
}): ReactNode {
  return <article className={`setting-card${staged ? " is-staged" : ""}`}>
    <div className="setting-heading">
      <div className="om-controller-card-heading"><span className="om-controller-card-icon"><Icon size={17} strokeWidth={1.8} aria-hidden="true" /></span><h2>{title}</h2></div>
      {extra}
    </div>
    {children}
  </article>;
}

/** Visualize the configured active travel, not a measured response curve. */
function RangePreview({ value, max, radial }: { value: UltimateBtRawRange; max: number; radial: boolean }): ReactNode {
  const start = value.start / max, end = value.end / max;
  if (!radial) return <div className="om-controller-range-track" aria-hidden="true">
    <span style={{ left: (100 * start) + "%", width: (100 * (end - start)) + "%" }} />
  </div>;
  return <svg className="om-controller-ring" viewBox="0 0 120 120" aria-hidden="true">
    <circle cx="60" cy="60" r="52" fill="var(--well)" stroke="var(--line-3)" />
    <circle cx="60" cy="60" r={52 * end} fill="var(--accent)" opacity=".34" />
    <circle cx="60" cy="60" r={52 * start} fill="var(--well)" stroke={start > 0 ? "var(--line-3)" : "none"} />
    <path d="M8 60H112 M60 8V112" fill="none" stroke="var(--line-3)" strokeDasharray="2 3" />
    <circle cx="60" cy="60" r="2" fill="var(--text-2)" />
  </svg>;
}

function RangeEditor({ label, value, max, disabled, onChange, children }: {
  label: string; value: UltimateBtRawRange; max: number; disabled: boolean;
  onChange: (value: UltimateBtRawRange) => void; children?: ReactNode;
}): ReactNode {
  const valid = value.start >= 0 && value.start < value.end && value.end <= max;
  const locked = disabled || !valid;
  const radial = max === 128;
  return <section className="om-controller-range">
    <div className="om-controller-subhead"><strong>{label}</strong><output>{valid ? percent(value.start, max) + " – " + percent(value.end, max) : "Unknown"}</output></div>
    {valid ? <>
      <RangePreview value={value} max={max} radial={radial} />
      <div className="om-controller-endpoints">
        {(["start", "end"] as const).map(key => {
          const name = key === "start" ? radial ? "Inner deadzone" : "Start threshold" : radial ? "Outer endpoint" : "Full press";
          const min = key === "start" ? 0 : value.start + 1;
          const limit = key === "start" ? value.end - 1 : max;
          const clamp = (raw: number) => Math.max(min, Math.min(limit, raw));
          return <StepperSlider key={key} id={"ultimate-range-" + label.toLowerCase().replace(/\s+/g,"-") + "-" + key}
            label={name} value={value[key]} min={min} max={limit} step={1} disabled={locked}
            scale={["0%", "", "100%"]}
            formatValue={raw => percent(raw, max)}
            parseReadout={text => {
              const raw = parseRangePercent(text, max);
              return raw === null ? null : clamp(raw);
            }}
            track={{ toPosition: raw => raw / max, fromPosition: position => clamp(Math.round(position * max)) }}
            onCommit={raw => onChange({ ...value, [key]: raw })} />;
        })}
      </div>
      <small className="setting-note">Type a percentage or step by {max === 128 ? "0.78125" : "0.39216"} percentage points (one firmware unit).</small>
      <button type="button" className="om-btn is-ghost is-sm om-controller-reset-range" disabled={locked || (value.start === 0 && value.end === max)}
        onClick={() => onChange({ start: 0, end: max })}>Full range</button>
    </> : <p className="setting-note">Unrecognized raw range {value.start}–{value.end}. Preserved without editing.</p>}
    {children}
  </section>;
}

function MappingEditor({ profile, original, disabled, change }: {
  profile: Profile; original: Profile; disabled: boolean;
  change: (button: UltimateBtPhysicalButton, value: UltimateBtMappingOutput) => void;
}): ReactNode {
  const [filter, setFilter] = useState<"all" | "changed">("all");
  const count = profile.mappings.filter((code, index) => code !== original.mappings[index]).length;
  return <>
    <div className="om-controller-subhead om-controller-map-toolbar">
      <span className="om-meta">Physical button → Xbox output</span>
      <Segmented ariaLabel="Show mappings" value={filter} onChange={setFilter} options={[
        { value: "all", label: "All" }, { value: "changed", label: "Edited (" + count + ")" },
      ]} />
    </div>
    <div className="om-controller-mapping-groups">
      {BUTTON_GROUPS.map(group => {
        const buttons = group.buttons.filter(button => {
          const i = ULTIMATE_BT_PHYSICAL_BUTTONS.indexOf(button);
          return filter === "all" || profile.mappings[i] !== original.mappings[i];
        });
        if (!buttons.length) return null;
        return <section className="om-controller-map-group" key={group.label}>
          <h3 className="om-label">{group.label}</h3>
          {buttons.map(button => {
            const index = ULTIMATE_BT_PHYSICAL_BUTTONS.indexOf(button);
            const options = mappingOptions(button);
            const known = options.find(o => ULTIMATE_BT_MAPPING_OUTPUT_CODES[o.value] === profile.mappings[index]);
            const edited = profile.mappings[index] !== original.mappings[index];
            const saved = options.find(o => ULTIMATE_BT_MAPPING_OUTPUT_CODES[o.value] === original.mappings[index]);
            return <div key={button} className={`om-controller-map-row${edited ? " is-staged" : ""}`}>
              <span className="om-controller-map-label">{PHYSICAL_LABELS[button] ?? button}</span>
              <div><OptionMenu ariaLabel={(PHYSICAL_LABELS[button] ?? button) + " output"} value={known?.value ?? null}
                options={options} disabled={disabled} onChange={value => change(button, value)} />
                {!known ? <small className="setting-note">Preserving {hex(profile.mappings[index])}</small> : null}
                {edited ? <small className="setting-note">Saved: {saved?.label ?? hex(original.mappings[index])}</small> : null}
              </div>
            </div>;
          })}
        </section>;
      })}
    </div>
    {filter === "changed" && !count ? <p className="setting-note">No edited mappings in this profile.</p> : null}
    <p className="setting-note">A/B and X/Y follow the physical Nintendo labels on the controller, not the Xbox layout. Unknown firmware assignments remain intact unless explicitly replaced. Turbo and Auto-turbo are experimental modifier commands available on Star, P1 and P2.</p>
  </>;
}

const MACRO_DIRECTIONS = Object.entries(ULTIMATE_BT_MACRO_DIRECTIONS).map(([name,value])=>({
  value, label: ({neutral:"Neutral",up:"Up",down:"Down",left:"Left",right:"Right",upLeft:"Up-left",upRight:"Up-right",downLeft:"Down-left",downRight:"Down-right"} as Record<string,string>)[name] ?? name,
}));
function macroStepLabel(step: UltimateBtMacroStep): string {
  const labels = MACRO_STEPS.filter(o=>o.value!==0&&(step.keyMask&o.value)!==0).map(o=>o.label);
  for (const [side,shift] of [["LS",0],["RS",4]] as const) {
    const direction=(step.digitalJoy>>shift)&15;
    if(direction)labels.push(side+" "+(MACRO_DIRECTIONS.find(o=>o.value===direction)?.label??hex(direction)));
  }
  return labels.join(" + ") || "Neutral / release";
}
function MacroStepEditor({ step, index, disabled, onChange, onRemove, removable }: {
  step: UltimateBtMacroStep; index:number; disabled:boolean;
  onChange:(step:UltimateBtMacroStep)=>void; onRemove:()=>void; removable:boolean;
}): ReactNode {
  return <section className="om-controller-step-editor">
    <div className="om-controller-step-header">
      <details className="om-controller-step-details">
        <summary><span className="om-meta">{String(index+1).padStart(2,"0")}</span><strong>{macroStepLabel(step)}</strong></summary>
        <div className="om-controller-step-buttons" role="group" aria-label={"Buttons for macro step "+(index+1)}>
          {MACRO_STEPS.filter(o=>o.value!==0).map(o=><button type="button" className={`om-btn is-sm${(step.keyMask&o.value)!==0?" is-selected":""}`}
            key={o.value} aria-pressed={(step.keyMask&o.value)!==0} disabled={disabled}
            onClick={()=>onChange({...step,keyMask:step.keyMask^o.value})}>{o.label}</button>)}
        </div>
        <div className="om-controller-grid">
          {SIDES.map((side,i)=><label className="om-controller-field" key={side}>{side==="left"?"Left stick":"Right stick"}
            <OptionMenu ariaLabel={side+" stick direction for macro step "+(index+1)} options={MACRO_DIRECTIONS}
              value={(step.digitalJoy>>(i*4))&15} disabled={disabled} onChange={direction=>onChange({...step,digitalJoy:(step.digitalJoy&~(15<<(i*4)))|(direction<<(i*4))})}/>
          </label>)}
        </div>
        <button type="button" className="om-btn is-ghost is-sm" disabled={disabled||(!step.keyMask&&!step.digitalJoy)}
          onClick={()=>onChange({...step,keyMask:0,digitalJoy:0})}>Clear step</button>
      </details>
      <label className="om-controller-step-duration"><span className="om-meta">Duration (raw)</span><input aria-label={"Duration of step "+(index+1)} type="number" min={0} max={65535}
        key={index+":"+step.timingIndex} defaultValue={step.timingIndex} disabled={disabled}
        onBlur={event=>{
          const timingIndex=event.currentTarget.valueAsNumber;
          if(Number.isInteger(timingIndex)&&timingIndex>=0&&timingIndex<=65535)onChange({...step,timingIndex});
          else event.currentTarget.value=String(step.timingIndex);
        }} onKeyDown={event=>{if(event.key==="Enter")event.currentTarget.blur();}}/>
      </label>
      <button type="button" className="om-icon-btn" title="Remove step" aria-label={"Remove step "+(index+1)}
        disabled={disabled||!removable} onClick={onRemove}><Trash2 size={15}/></button>
    </div>
  </section>;
}
function MacroEditor({ profile, disabled, change }: {
  profile: Profile; disabled: boolean; change: (index: 0 | 1 | 2 | 3, value: UltimateBtMacro | null) => void;
}): ReactNode {
  const [selected, setSelected] = useState(0);
  const valid = profile.macroCount <= 4 && profile.macros.every((m, i) => m.valid &&
    ((m.trigger !== 0) === (i < profile.macroCount)) && (m.trigger !== 0 || m.stepCount === 0));
  const index = selected as 0 | 1 | 2 | 3;
  const m = profile.macros[index];
  const active = m.trigger !== 0;
  const safe = valid && (!active || MACRO_TRIGGERS.some(x => x.value === m.trigger) &&
    m.steps.every(isUltimateBtMacroStepSupported));
  const locked = disabled || !safe;
  const update = (patch: Partial<UltimateBtMacro>) => change(index, { trigger: m.trigger, steps: m.steps, ...patch });
  return <>
    <p className="setting-note">Experimental · playback unverified. Choose a physical trigger, then expand each step to select simultaneous buttons and stick directions.</p>
    <div className="om-controller-subhead"><span className="om-label">Macro slot</span><span className="om-meta">{profile.macroCount} / 4 used</span></div>
    <Segmented ariaLabel="Macro slot" value={selected} onChange={setSelected}
      options={profile.macros.map((macro, i) => ({ value: i, label: (i + 1) + (macro.trigger ? " •" : "") }))} />
    {!safe ? <p className="setting-note">Unrecognized macro · read-only ({hex(m.trigger)}).</p>
      : !active ? <div className="om-controller-empty">
        <p>Empty macro slot</p>
        <button type="button" className="om-btn" disabled={locked || index !== profile.macroCount}
          onClick={() => change(index, { trigger: 0x2000, steps: [
            { timingIndex: 500, keyMask: 0x200, digitalJoy: 0 }, { timingIndex: 500, keyMask: 0, digitalJoy: 0 },
            { timingIndex: 500, keyMask: 0x100, digitalJoy: 0 }, { timingIndex: 500, keyMask: 0, digitalJoy: 0 },
          ] })}>Add macro</button>
        {index !== profile.macroCount ? <small className="setting-note">Use the first empty slot.</small> : null}
      </div> : <>
        <label className="om-controller-field">Physical trigger
          <OptionMenu ariaLabel="Physical macro trigger" options={MACRO_TRIGGERS} value={m.trigger} disabled={locked} onChange={trigger => update({ trigger })} />
        </label>
        <div className="om-controller-macro-table">
          {m.steps.map((step,n)=><MacroStepEditor key={n} step={step} index={n} disabled={locked} removable={m.steps.length>1}
            onChange={next=>update({steps:m.steps.map((s,k)=>k===n?next:s)})}
            onRemove={()=>update({steps:m.steps.filter((_,k)=>k!==n)})}/>)}
        </div>
        <div className="om-controller-sequence" aria-label="Macro sequence preview">{m.steps.map((step, i) => <span key={i} title={"Raw duration: " + step.timingIndex}>{macroStepLabel(step)}</span>)}</div>
        <p className="setting-note">Duration uses raw timer values, not verified milliseconds. Button combinations are physical inputs before remapping. Stick steps use full deflection; if any step uses a stick direction, neutral steps also center the macro sticks.</p>
        <div className="om-controller-actions">
          <button type="button" className="om-btn" disabled={locked || m.steps.length >= 18}
            onClick={() => update({ steps: [...m.steps, { timingIndex: 500, keyMask: 0, digitalJoy: 0 }] })}>Add step ({m.steps.length}/18)</button>
          <button type="button" className="om-btn is-ghost" disabled={locked || index !== profile.macroCount - 1}
            onClick={() => change(index, null)}>Remove macro</button>
        </div>
        {index !== profile.macroCount - 1 ? <small className="setting-note">Remove the last active macro first; firmware requires contiguous slots.</small> : null}
      </>}
  </>;
}

function LiveDiagnostics({ sample, testing, disabled }: { sample?: NonNullable<typeof workspace.state.sample>; testing: boolean; disabled: boolean }): ReactNode {
  return <>
    <div className="om-controller-actions">
      <button type="button" className="om-btn is-primary" disabled={disabled} onClick={workspace.toggleTest}>{testing ? "Stop live test" : "Start live test"}</button>
      <span className="om-meta" role="status">{testing ? "Reading live input" : sample ? "Test stopped" : "Ready"}</span>
    </div>
    <StickCircularityTest sample={sample} testing={testing} />
    <div className="om-controller-grid">
      {SIDES.map(side => {
        const trigger = sample && (side === "left" ? sample.leftTrigger : sample.rightTrigger);
        return <section className="om-controller-live" key={side}>
          <div className="om-controller-subhead"><strong>{titleCase(side)} trigger</strong><output>{trigger === undefined ? "—" : percent(trigger, 255)}</output></div>
          <progress aria-label={side + " trigger"} max={255} value={trigger ?? 0} />
        </section>;
      })}
    </div>
    {sample ? <div className="om-controller-diagnostics">
      <span>Raw button mask <code>{hex(sample.buttonMask)}</code></span>
      <span>Rear paddles (raw): P1 {sample.p1 ? "on" : "off"} · P2 {sample.p2 ? "on" : "off"}</span>
    </div> : null}
    <p className="setting-note">Stop the test to edit or apply settings.</p>
  </>;
}

function Summary({ config, version, kind, battery }: { config: Config; version: typeof workspace.state.version; kind: typeof workspace.state.kind; battery?: number }): ReactNode {
  const figures = [
    { label: "Active profile", value: config.activeProfile === null ? "None" : String(config.activeProfile + 1), sub: config.activeProfile === null ? "No custom slot" : config.profiles[config.activeProfile]?.name || "Onboard profile" },
    { label: "Stored profiles", value: config.profiles.filter(p => p.state === "enabled").length + " / 3", sub: "Initialized slots" },
    { label: "Connection", value: kind === "wired" ? "USB" : kind === "receiver" ? "2.4 GHz" : "—", sub: "Configuration mode" },
    { label: "Battery", value: battery === undefined ? "—" : battery + "%", sub: "Device estimate" },
  ];
  return <>
    <section className="om-panel is-lit om-setup">
      <header className="om-panel-head"><h2>Current setup</h2><span className="om-meta">Read from the device</span></header>
      <div className="om-setup-figures" style={{ "--cols": "4" }}>
        {figures.map(figure => <div className="om-setup-figure" key={figure.label}><span className="om-label">{figure.label}</span><span className="om-fig">{figure.value}</span><span className="om-meta" title={figure.label === "Battery" ? (kind === "receiver" ? "Receiver diagnostic estimate; field interpretation inferred from captures." : "Controller firmware voltage-based estimate.") : undefined}>{figure.sub}</span></div>)}
      </div>
    </section>
    <Card title="Device information" icon={Gamepad2}>
      <div className="om-controller-detail"><span>Model</span><strong>Ultimate Bluetooth · first generation</strong></div>
      <div className="om-controller-detail"><span>Gamepad mode</span><strong>{config.gamepadMode === 3 ? "Windows / XInput" : "Unsupported mode (" + config.gamepadMode + ")"}</strong></div>
      <div className="om-controller-detail"><span>{version?.target === "receiver" ? "Receiver firmware" : "Controller firmware"}</span><strong>{version ? (version.firmware / 100).toFixed(2) : "—"}</strong></div>
      <p className="setting-note">Firmware updates, calibration and factory reset are not implemented.</p>
    </Card>
  </>;
}

export function ControllerPage({ onActiveChange, onConnectionChange, onBatteryChange, onBack, visible }: {
  onActiveChange: (active: boolean) => void; onConnectionChange: (connected: boolean) => void;
  onBatteryChange: (percent: number | undefined) => void; onBack: () => void; visible: boolean;
}): ReactNode {
  const [state, setState] = useState(workspace.state);
  const [tab, setTab] = useState<Tab>("overview");
  const [slot, setSlot] = useState(0);
  const [edits, setEdits] = useState<UltimateBtProfileEdit[]>([]);
  const [error, setError] = useState("");
  const [showRecovery, setShowRecovery] = useState(false);
  const previousSnapshot = useRef<Config | undefined>(undefined);
  const panel = useRef<HTMLElement>(null);

  useEffect(() => { workspace.initialize(); setState(workspace.state); return workspace.subscribe(() => setState(workspace.state)); }, []);
  useEffect(() => { onActiveChange(state.active); }, [state.active, onActiveChange]);
  useEffect(() => { onConnectionChange(!!state.snapshot); }, [state.snapshot, onConnectionChange]);
  useEffect(() => { onBatteryChange(state.batteryPercent); }, [state.batteryPercent, onBatteryChange]);
  useEffect(() => { if (!visible || tab !== "advanced") void workspace.stopTest(); }, [visible, tab]);
  useEffect(() => {
    // Successful reads/writes replace the baseline. Preserve the selected
    // slot across Apply, but choose the device's active slot on a new session.
    if (!previousSnapshot.current && state.snapshot) setSlot(state.snapshot.activeProfile ?? 0);
    if (!state.snapshot) setTab("overview");
    previousSnapshot.current = state.snapshot;
    setEdits([]); setError("");
  }, [state.snapshot]);

  const snapshot = state.snapshot;
  const preview = useMemo(() => {
    if (!snapshot || !edits.length) return snapshot;
    try { return parseUltimateBtConfiguration(editUltimateBtProfiles(snapshot.raw, edits)); }
    catch { return snapshot; }
  }, [snapshot, edits]);
  const profile = preview?.profiles[slot];
  const busy = state.busy || state.testing;
  const writable = workspace.writable();
  const availabilityPending = edits.some(edit => edit.enabled !== undefined);
  const locked = busy || !writable || availabilityPending || profile?.state !== "enabled";
  const available = (key: keyof Profile["sectionFlags"]) => !locked && profile?.sectionFlags[key] === ULTIMATE_BT_PROFILE_ENABLED &&
    !(key === "macros" && profile.extension?.macros.overridesStandard) &&
    !(key === "vibration" && profile.extension?.vibration.overridesStandard);

  function stage(patch: Partial<UltimateBtProfileEdit>) {
    if (!snapshot || locked) return;
    // Keep only profiles whose bytes differ from the baseline. Existing
    // unknown fields are preserved by the protocol's copy-on-write editor.
    const old = edits.find(e => e.profile === slot) ?? { profile: slot };
    const next = { ...old, ...patch, profile: slot };
    const list = [...edits.filter(e => e.profile !== slot), next];
    try {
      editUltimateBtProfiles(snapshot.raw, list);
      setEdits(list.filter(edit => !sameBytes(editUltimateBtProfiles(snapshot.raw, [edit]), snapshot.raw)));
      setError("");
    } catch (e) { setError(String(e)); }
  }
  const staged = edits.find(e => e.profile === slot);
  const originalProfile = snapshot?.profiles[slot];
  const availabilityReason = !snapshot || !originalProfile ? "No profile loaded." :
    !writable ? "This session is read-only." :
    snapshot.activeProfile === slot ? "Switch to another profile on the controller before disabling this one." :
    originalProfile.state !== "enabled" && originalProfile.state !== "disabled" ? "This slot is not initialized." :
    Object.values(originalProfile.sectionFlags).some(flag => flag !== ULTIMATE_BT_PROFILE_ENABLED) ? "This slot contains uninitialized sections." :
    edits.some(edit => edit.profile !== slot || edit.enabled === undefined) ? "Apply or revert other edits first." :
    originalProfile.state === "enabled" && snapshot.profiles.filter(p => p.state === "enabled").length <= 1 ? "Keep at least one profile enabled." : "";
  function stageAvailability(enabled: boolean) {
    if (!snapshot || !originalProfile || busy || availabilityReason) return;
    if (enabled === (originalProfile.state === "enabled")) {
      setEdits([]); setError(""); return;
    }
    const next: UltimateBtProfileEdit[] = [{profile: slot, enabled}];
    try {
      editUltimateBtProfiles(snapshot.raw, next);
      setEdits(next);
      setError("");
    } catch (error) { setError(String(error)); }
  }
  const discard = () => { setEdits([]); setError(""); };
  const confirmDiscard = () => !edits.length || confirm("Discard unapplied controller changes?");
  function apply() {
    if (!snapshot || !edits.length || busy || !writable) return;
    setError("");
    void workspace.apply(edits);
  }
  function copyFrom(sourceIndex: number) {
    if (!snapshot || !profile || locked) return;
    const source = snapshot.profiles[sourceIndex];
    if (!source || source.state !== "enabled" || sourceIndex === slot) return;
    // Copy known ordinary values only, so a source slot's unknown fields
    // and special/macro assignments are not copied silently.
    const patch: Partial<UltimateBtProfileEdit> = {};
    if (available("mapping") && source.sectionFlags.mapping === ULTIMATE_BT_PROFILE_ENABLED) {
      const mappings = { ...staged?.mappings };
      ULTIMATE_BT_PHYSICAL_BUTTONS.forEach((button, index) => {
        const output = OUTPUTS.find(o => ULTIMATE_BT_BASIC_OUTPUT_CODES[o.value] === source.mappings[index]);
        if (output) mappings[button] = output.value;
      });
      if (Object.keys(mappings).length) patch.mappings = mappings;
    }
    if (available("vibration") && !source.extension?.vibration.overridesStandard && source.sectionFlags.vibration === ULTIMATE_BT_PROFILE_ENABLED) {
      const vibration = { ...staged?.vibration };
      for (const side of SIDES) {
        const level = Math.round(source.vibration[side] * 5);
        if (level >= 0 && level <= 5 && Math.abs(source.vibration[side] - level / 5) < 1e-5) vibration[side] = level;
      }
      if (Object.keys(vibration).length) patch.vibration = vibration;
    }
    for (const section of ["sticks", "triggers"] as const) {
      if (!available(section) || source.sectionFlags[section] !== ULTIMATE_BT_PROFILE_ENABLED) continue;
      const ranges = { ...staged?.[section] };
      for (const side of SIDES) {
        const range = source[section][side], max = section === "sticks" ? 128 : 255;
        if (range.start >= 0 && range.start < range.end && range.end <= max) ranges[side] = range;
      }
      if (Object.keys(ranges).length) patch[section] = ranges;
    }
    if (Object.keys(patch).length) stage(patch);
  }
  function switchTab(next: Tab) {
    setTab(next);
    panel.current?.closest(".full-desktop-content")?.scrollTo({ top: 0 });
  }
  function tabKey(event: KeyboardEvent<HTMLButtonElement>, current: Tab) {
    const index = TABS.findIndex(t => t.id === current);
    const rtl = document.documentElement.dir === "rtl";
    let next: number;
    if (event.key === (rtl ? "ArrowLeft" : "ArrowRight")) next = (index + 1) % TABS.length;
    else if (event.key === (rtl ? "ArrowRight" : "ArrowLeft")) next = (index - 1 + TABS.length) % TABS.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = TABS.length - 1;
    else return;
    event.preventDefault();
    switchTab(TABS[next].id);
    document.getElementById("ultimate-tab-" + TABS[next].id)?.focus();
  }
  const feature = (key: UltimateBtFeature) => <SwitchRow key={key} label={FEATURE_LABELS[key]}
    value={!!((profile?.featureBits ?? 0) & ULTIMATE_BT_FEATURE_BITS[key])}
    disabled={!available("features")} onChange={value => stage({ features: { ...staged?.features, [key]: value } })} />;
  const profileOptions = snapshot?.profiles.map((p, i) => ({
    value: i, label: (preview?.profiles[i]?.name || "Profile " + (i + 1)) + (snapshot.activeProfile === i ? " · active" : "") +
      ((preview?.profiles[i]?.state ?? p.state) !== "enabled" ? " (" + (preview?.profiles[i]?.state ?? p.state) + ")" : "") + (edits.some(e => e.profile === i) ? " *" : ""),
  })) ?? [];

  return <section className="page page-overview om-page om-device-page om-controller-page" ref={panel}>
    <div className="om-device-layout">
      <header className="om-device-rail">
        <nav className="om-crumbs" aria-label="Device breadcrumb"><button type="button" onClick={onBack}>Devices</button><ChevronRight strokeWidth={2} aria-hidden="true" /><span aria-current="page">8BitDo Ultimate Bluetooth</span></nav>
        <h1 className="om-device-name">8BitDo Ultimate Bluetooth</h1>
        <p className="om-device-status">
          <span className="om-device-fact"><span className={snapshot ? "om-dot is-ok" : "om-dot"} />{snapshot ? "Configuration mode" : state.busy ? "Connecting…" : state.active ? "Configuration pending" : "Gamepad mode"}</span>
          {state.kind ? <span className="om-device-fact"><Usb size={15} />{state.kind === "wired" ? "Wired" : "2.4 GHz"}</span> : null}
        </p>
        <div className="om-controller-art" aria-hidden="true"><Gamepad2 size={76} strokeWidth={1.35} /></div>
        {state.active ? <div className="om-controller-rail-actions">
          <span className="om-controller-mode"><AlertTriangle size={14} />Gamepad input disabled</span>
          <button type="button" className="om-btn" disabled={state.busy} onClick={() => { if (confirmDiscard()) { discard(); void workspace.disconnect(); } }}>Return to gamepad</button>
          <p className="setting-note">Disconnect before closing or reloading. Gamepad input is unavailable in this mode.</p>
        </div> : <button type="button" className="om-btn is-primary" disabled={state.busy} onClick={() => void workspace.connect()}>Enter configuration mode</button>}

      </header>
      <div className="om-device-workspace">
        {snapshot ? <nav className="om-tabs" role="tablist" aria-label="Controller settings">
          {TABS.map(({ id, label, icon: Icon }) => <button key={id} id={"ultimate-tab-" + id} type="button" role="tab"
            className={`om-tab${tab === id ? " is-active" : ""}`} aria-selected={tab === id} aria-controls="ultimate-tab-panel"
            tabIndex={tab === id ? 0 : -1} onClick={() => switchTab(id)} onKeyDown={e => tabKey(e, id)}><Icon size={15} strokeWidth={1.8} /><span>{label}</span></button>)}
        </nav> : null}
        {!snapshot ? <Card title={state.active ? "Connection" : "Gamepad mode"} icon={Gamepad2}>
          <p role="status" className="setting-note">{state.status}</p>
          {state.choosing ? <button type="button" className="om-btn is-primary" disabled={state.busy} onClick={() => void workspace.authorize()}>Choose configuration device</button> : null}
          {!state.active ? <p className="setting-note">Enter configuration mode to edit onboard settings and run live input tests.</p> : null}
          <div className="om-controller-actions">
            <button type="button" className="om-btn is-ghost is-sm" aria-expanded={showRecovery} onClick={() => setShowRecovery(!showRecovery)}>Connection help</button>
          </div>
          {showRecovery ? <div className="om-controller-recovery"><p className="setting-note">If the controller is stuck in configuration mode, recover it here or reconnect it physically.</p>
            <button type="button" className="om-btn" disabled={state.busy || (state.active && !state.choosing)} onClick={() => void workspace.recover()}>Recover gamepad mode</button>
          </div> : null}
        </Card> : null}
        {state.uncertain ? <p className="om-controller-warning" role="alert">Write state uncertain. Disconnect, reconnect and inspect the backup before writing again.</p> : null}
        {snapshot && !writable && !state.uncertain ? <p className="om-controller-warning">Read-only session: this firmware or mode is not validated for writes.</p> : null}
        {snapshot && profile ? <div className="om-device-body" id="ultimate-tab-panel" role="tabpanel" aria-labelledby={"ultimate-tab-" + tab}>
          {tab === "overview" ? <Summary config={snapshot} version={state.version} kind={state.kind} battery={state.batteryPercent} /> : null}
          {tab !== "overview" && tab !== "advanced" && tab !== "profiles" && profile.state !== "enabled" ? <div className="workspace-tab-empty"><p>Profile {slot + 1} is {profile.state}.</p><small>Only initialized, enabled slots can be edited. Select another slot.</small></div> : null}
          {tab === "performance" || tab === "buttons" || tab === "macro" ? <p className="om-meta">Editing {profile.name || "Profile " + (slot + 1)}</p> : null}
          {tab === "performance" ? <>
            <Card title="Sticks" icon={SlidersHorizontal} staged={!!staged?.sticks || !!staged?.features && Object.keys(staged.features).some(k => k.startsWith("invert") || k === "swapSticks" || k === "swapLeftStickDpad" || k === "disableDeadzone" || k === "fourWayDpad")}>
              <p className="setting-note">Green shows configured active travel. The inner and outer limits are independent for each stick; these are not measured response curves.</p>
              <div className="om-controller-grid">
                {SIDES.map(side => <RangeEditor key={side} label={titleCase(side) + " stick"} value={profile.sticks[side]} max={128}
                  disabled={!available("sticks")} onChange={value => stage({ sticks: { ...staged?.sticks, [side]: value } })}>
                  {side === "left" ? <>{feature("invertLeftX")}{feature("invertLeftY")}</> : <>{feature("invertRightX")}{feature("invertRightY")}</>}
                </RangeEditor>)}
              </div>
              {feature("swapSticks")}
              {feature("swapLeftStickDpad")}
              {feature("disableDeadzone")}
              {feature("fourWayDpad")}
              <p className="setting-note">Measure stick circularity in Advanced → Live input test.</p>
              <details className="om-controller-note"><summary>About stick processing</summary><p className="setting-note">Disable deadzone reduces the built-in radial threshold (128 to 48 internal units) and adjusts firmware scaling. A small built-in deadzone remains. It does not change the configured inner or outer endpoints. Hardware behavior still needs verification.</p></details>
            </Card>
            <Card title="Triggers" icon={Gauge} staged={!!staged?.triggers || staged?.features?.swapTriggers !== undefined}>
              <div className="om-controller-grid">{SIDES.map(side => <RangeEditor key={side} label={titleCase(side) + " trigger"} value={profile.triggers[side]} max={255}
                disabled={!available("triggers")} onChange={value => stage({ triggers: { ...staged?.triggers, [side]: value } })} />)}</div>
              {feature("swapTriggers")}
            </Card>
            <Card title="Vibration" icon={Vibrate} staged={!!staged?.vibration}>
              {profile.extension?.vibration.overridesStandard ? <p className="om-controller-warning">This profile uses extended motor ranges. Standard intensity settings are inactive; see Advanced for the stored values.</p> : null}
              <div className="om-controller-grid">{SIDES.map(side => {
                const raw = profile.vibration[side], level = Math.round(raw * 5);
                const known = level >= 0 && level <= 5 && Math.abs(raw - level / 5) < 1e-5;
                return <section className="om-controller-motor" key={side}>
                  <div className="om-controller-subhead"><strong>{titleCase(side)} motor</strong><output>{known ? (level * 20) + "%" : "Unknown"}</output></div>
                  <Segmented ariaLabel={side + " motor intensity"} value={known ? level : null} disabled={!available("vibration")}
                    options={Array.from({ length: 6 }, (_, value) => ({ value, label: String(value) }))} onChange={value => {
                      stage({ vibration: { ...staged?.vibration, [side]: value } });
                      void workspace.previewVibration(side, value);
                    }} />
                  <div className="om-controller-scale"><small>Off</small><small>Maximum</small></div>
                  <button type="button" className="om-btn is-ghost is-sm" disabled={!available("vibration") || !known || level === 0}
                    onClick={() => void workspace.previewVibration(side, level)}>Test motor</button>
                </section>;
              })}</div>
            </Card>
            <p className="setting-note">Selecting a vibration level previews that motor without saving. Apply commits the selected settings. Stick processing flags remain experimental.</p>
          </> : null}
          {tab === "buttons" ? <Card title="Remap" icon={Gamepad2}
            staged={profile.mappings.some((code, i) => code !== snapshot.profiles[slot].mappings[i])}>
            <MappingEditor key={slot} profile={profile} original={snapshot.profiles[slot]} disabled={!available("mapping")}
              change={(button, value) => stage({ mappings: { ...staged?.mappings, [button]: value } })} />
          </Card> : null}
          {tab === "macro" ? <Card title="Macros" icon={Keyboard} staged={!!staged?.macros}>
            {profile.extension?.macros.overridesStandard ? <p className="om-controller-warning">This profile uses extended macro storage. The standard macro editor is read-only.</p> : null}
            <MacroEditor key={slot} profile={profile} disabled={!available("macros")}
              change={(index, value) => stage({ macros: { ...staged?.macros, [index]: value } })} />
          </Card> : null}
          {tab === "advanced" ? <>
            <Card title="Live input test" icon={Activity}><LiveDiagnostics sample={state.sample} testing={state.testing} disabled={state.busy || state.uncertain} /></Card>
            <Card title="Diagnostics" icon={Usb}>
              <div className="om-controller-detail"><span>Driver</span><strong>8BitDo · Ultimate Bluetooth</strong></div>
              <div className="om-controller-detail"><span>Configuration VID / PID</span><code>0x2dc8 / 0x6007</code></div>
              <div className="om-controller-detail"><span>Configuration bytes</span><code>{snapshot.raw.length}</code></div>
              <div className="om-controller-detail"><span>Automatic backups</span><span>Last 8 per connection type, stored in this browser</span></div>
              <div className="om-controller-detail"><span>Last operation</span><span role="status">{state.status}</span></div>
              <div className="om-controller-actions">
                <button type="button" className="om-btn" disabled={busy || state.uncertain} onClick={() => { if (confirmDiscard()) void workspace.reload(); }}>Read again</button>
                <button type="button" className="om-btn" disabled={state.busy} onClick={() => workspace.downloadBackup()}>Download current backup</button>
                <button type="button" className="om-btn" disabled={state.busy} onClick={workspace.downloadPreviousBackup}>Download last pre-write backup</button>
                <button type="button" className="om-btn" onClick={workspace.downloadLog}>Download diagnostics</button>
              </div>
            </Card>
            <Card title="Firmware extensions" icon={Layers}>
              {snapshot.extended.length === 0 ? <p className="setting-note">Extended configuration is not available through the receiver. Connect by USB to inspect it.</p> :
                <><p className="setting-note">Read-only information from the extended configuration. Uninitialized sections are left untouched.</p>
                  {snapshot.profiles.map((stored,i) => {
                    const ext=stored.extension;
                    if(!ext)return null;
                    const flagLabel=(flag:number)=>flag===0xffffffff?"Uninitialized":flag===ULTIMATE_BT_PROFILE_ENABLED?"Initialized":flag===0?"Off":flag===0x20190000?"Disabled":hex(flag);
                    return <section className="om-controller-range" key={i}>
                      <strong>{stored.name || "Profile "+(i+1)}</strong>
                      <div className="om-controller-detail"><span>Extended macros</span><span>{flagLabel(ext.macros.flag)}{ext.macros.initialized?" · "+ext.macros.rawCount+" records":""}</span></div>
                      <div className="om-controller-detail"><span>Extended vibration</span><span>{flagLabel(ext.vibration.flag)}</span></div>
                      {ext.vibration.initialized ? <>
                        <div className="om-controller-detail"><span>Left motor (raw)</span><code>{ext.vibration.left.start}–{ext.vibration.left.end}</code></div>
                        <div className="om-controller-detail"><span>Right motor (raw)</span><code>{ext.vibration.right.start}–{ext.vibration.right.end}</code></div>
                        <div className="om-controller-detail"><span>Motor suppression</span><span>{ext.vibration.suppressed?"On":"Off"}</span></div>
                      </> : null}
                    </section>;
                  })}
                </>}
            </Card>
          </> : null}
          {tab === "profiles" ? <Card title="Onboard profiles" icon={Layers} staged={staged?.enabled !== undefined || staged?.name !== undefined || !!staged?.mappings || !!staged?.vibration || !!staged?.sticks || !!staged?.triggers}>
            <label className="om-controller-field">Editing profile
              <OptionMenu ariaLabel="Profile to edit" value={slot} options={profileOptions} disabled={busy} onChange={setSlot} />
            </label>
            <p className="setting-note">Active on device: {snapshot.activeProfile === null ? "Default (no custom slot)" : snapshot.profiles[snapshot.activeProfile]?.name || "Profile " + (snapshot.activeProfile + 1)}. Selecting a profile here changes which slot you edit, not the active hardware slot.</p>
            <SwitchRow label="Profile enabled" value={profile.state === "enabled"} disabled={busy || !!availabilityReason} onChange={stageAvailability} />
            <p className="setting-note">{availabilityReason || (availabilityPending ? "Apply or revert the availability change before editing settings." : "Disable an inactive profile without erasing its settings. Re-enable it to restore access. Experimental.")}</p>
            <label className="om-controller-field">Profile name (experimental)
              <input key={slot + ":" + (profile.name ?? "")} defaultValue={profile.name ?? ""} maxLength={31} disabled={locked}
                onBlur={event => {
                  const value = event.currentTarget.value;
                  if (new TextEncoder().encode(value).length > 31) { setError("Name exceeds 31 UTF-8 bytes."); event.currentTarget.value = profile.name ?? ""; return; }
                  if (value !== (profile.name ?? "")) stage({ name: value });
                }} onKeyDown={event => { if (event.key === "Enter") event.currentTarget.blur(); }} />
            </label>
            <label className="om-controller-field">Copy settings from
              <OptionMenu ariaLabel="Copy ordinary settings from profile" value={null} disabled={locked}
                options={snapshot.profiles.flatMap((source, i) => i !== slot && source.state === "enabled" ? [{ value: i, label: "Copy from profile " + (i + 1) }] : [])}
                onChange={copyFrom} />
            </label>
            <p className="setting-note">Copies mappings, vibration and analog ranges only. The destination name, macros and special flags stay unchanged.</p>
            <p className="setting-note">Use the controller’s profile button to activate a slot. Creating a new slot or permanently erasing one is not yet supported.</p>
          </Card> : null}
          {state.busy || error || (state.status !== "Configuration loaded." && tab !== "advanced") ? <p className={error ? "om-controller-warning" : "setting-note"} role={error ? "alert" : "status"}>{error || state.status}</p> : null}
        </div> : null}
        {snapshot && edits.length > 0 ? <div className={`apply-bar om-controller-apply${state.busy ? " is-applying" : ""}`} role="region" aria-label="Pending controller changes">
          <span className="apply-bar-label"><PenLine strokeWidth={1.8} aria-hidden="true" />{edits.length === 1 ? "1 modified profile" : edits.length + " modified profiles"}</span>
          <div className="apply-bar-actions"><button type="button" className="apply-bar-revert" disabled={state.busy} onClick={discard}>Revert</button>
            <button type="button" className="apply-bar-apply" disabled={busy || !writable} onClick={apply}>{state.busy ? "Applying…" : "Apply"}</button></div>
        </div> : null}
      </div>
    </div>
  </section>;
}
