"use client";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { BRAND } from "@/config/brand";
import { useLab, type Panel } from "@/lab/store";
import { Stage } from "@/lab/three";
import { Icon, type IconName } from "@/components/Icon";
import { Sheet, Progress } from "@/components/ui";
import { useToast } from "@/components/Toast";
import { createScene } from "@/lib/labs";
import { createClient } from "@/lib/supabase/client";
import { RuntimeContext } from "@/lab/runtime/context";
import { useLabRuntime } from "@/lab/runtime/useLabRuntime";
import { LAB_LABEL, MODE_LABEL } from "@/lib/types";
import type { LabMode } from "@/lab/types";
import { GeneratePanel, InspectorPanel, InstrumentLayer, InsightBubble, LearnPanel, PartsPanel, ReadingsPanel, TutorPanel } from "../panels";
import { guardAction } from "./guard";
import { buildReport } from "./report";
import "../lab.css";
import "../panels/panels.css";

function useWide() {
  const [wide, setWide] = useState(false);
  useEffect(() => { const q = window.matchMedia("(min-width: 900px)"); const f = () => setWide(q.matches); f(); q.addEventListener("change", f); return () => q.removeEventListener("change", f); }, []);
  return wide;
}

const TOOLS: Record<string, { select: string; wire: string; probe: string }> = {
  electronics: { select: "Select", wire: "Wire", probe: "Probe" },
  structural: { select: "Select", wire: "Member", probe: "Probe" },
  mechanical: { select: "Select", wire: "Connect", probe: "Probe" },
};

function readoutsFor(labType: string, g: Record<string, number> | undefined): { label: string; value: string; bad?: boolean }[] {
  if (!g) return [];
  const f = (v: number | undefined, unit: string, scale = 1) => (v === undefined || !isFinite(v) ? "—" : `${Math.abs(v * scale) < 1e-4 ? 0 : +(v * scale).toPrecision(3)} ${unit}`);
  if (labType === "electronics") return [{ label: "V", value: f(g.supplyV, "V") }, { label: "I", value: f(g.totalCurrentA, g.totalCurrentA !== undefined && Math.abs(g.totalCurrentA) < 1 ? "mA" : "A", Math.abs(g.totalCurrentA ?? 1) < 1 ? 1000 : 1), bad: (g.maxLimitRatio ?? 0) > 1 }];
  if (labType === "structural") return [{ label: "Max stress", value: f(g.maxStressMPa, "MPa"), bad: (g.maxUtilization ?? 0) >= 1 }, { label: "Deflection", value: f(g.maxDeflectionMm, "mm") }];
  return [{ label: "Input", value: f(g.inputRpm, "rpm") }, { label: "Output", value: f(g.outputRpm, "rpm") }];
}

export default function LabShell({ demo = false, onClose, profile }: { demo?: boolean; onClose?: () => void; profile?: { level: number | null; insights: boolean; reduceMotion: boolean; dataSaver: boolean } }) {
  const router = useRouter();
  const toast = useToast();
  const wide = useWide();
  const s = useLab();
  const rt = useLabRuntime({ insights: profile?.insights !== false, local: demo });
  const [goalsOpen, setGoalsOpen] = useState(true);
  const [notes, setNotes] = useState("");
  const [showCompletion, setShowCompletion] = useState(false);

  useEffect(() => { if (!s.stageMessage) return; const t = setTimeout(() => useLab.getState().setStageMessage(null), 3200); return () => clearTimeout(t); }, [s.stageMessage]);
  useEffect(() => { if (s.completed && s.mode !== "sandbox") { setShowCompletion(true); if (!demo) void recordProgress(); } }, [s.completed]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (/INPUT|TEXTAREA|SELECT/.test(t.tagName)) return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === "z") { e.preventDefault(); e.shiftKey ? useLab.getState().redo() : useLab.getState().undo(); }
      else if (mod && e.key.toLowerCase() === "y") { e.preventDefault(); useLab.getState().redo(); }
      else if (e.key.toLowerCase() === "h") useLab.setState((x) => ({ hideControls: !x.hideControls }));
      else if (e.key === " ") { e.preventDefault(); const r = useLab.getState().run; r === "running" ? rt.pause() : rt.play(); }
      else if (e.key === "Delete" || e.key === "Backspace") useLab.getState().removeSelected();
      else if (e.key === "Escape") { useLab.getState().setPlacing(null); useLab.getState().setTool("select"); useLab.getState().select([]); }
    };
    window.addEventListener("keydown", down);
    return () => window.removeEventListener("keydown", down);
  }, [rt]);

  async function recordProgress() {
    const st = useLab.getState();
    if (!st.course?.topicId) return;
    const supabase = createClient();
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) return;
    const goalsMet = st.goalResults.filter((g) => g.ok).length;
    await supabase.from("progress").upsert({ user_id: auth.user.id, topic_id: st.course.topicId, percent: 100, goals_met: goalsMet, completed_at: new Date().toISOString(), xp: 50 + goalsMet * 10, updated_at: new Date().toISOString() });
    await supabase.from("activity_days").upsert({ user_id: auth.user.id, day: new Date().toISOString().slice(0, 10) });
  }

  const step = s.template?.steps[s.stepState.current];
  const guard = (a: Parameters<typeof guardAction>[1]) => guardAction({ mode: s.mode, template: s.template, stepIndex: s.stepState.current }, a);
  const pickTool = (t: "select" | "wire" | "probe") => { const g = guard({ type: "tool", tool: t }); if (!g.ok) return toast(g.reason); useLab.getState().setTool(t); };

  const readouts = readoutsFor(s.labType, s.snapshot?.globals);
  const course = s.course ? `${s.course.courseTitle}` : `Sandbox · ${LAB_LABEL[s.labType]}`;
  const sub = s.course ? (s.mode === "guided" && s.template?.steps.length ? `${s.course.topicTitle} · Step ${Math.min(s.stepState.current + 1, s.template.steps.length)}/${s.template.steps.length}` : s.course.topicTitle) : s.save === "saved" ? "Autosaved" : s.save === "saving" ? "Saving…" : s.save === "offline" ? "Offline: saved on this device" : "Couldn't sync: saved on this device";
  const goalsMet = s.goalResults.filter((g) => g.ok).length;
  const sel = s.scene.parts.find((p) => p.id === s.selection[0]);

  function close() { if (onClose) return onClose(); router.push("/lab"); }
  async function branch() {
    try { const id = await createScene({ labType: s.labType, mode: "sandbox", title: `${s.title} (experiment)`, branchOf: s.sceneId, scene: s.scene }); router.push(`/lab/${id}`); }
    catch (e) { toast((e as Error).message, true); }
  }

  const panelTitle: Record<string, string> = { parts: "Parts", inspector: "Inspector", readings: "Readings", tutor: "Tutor", learn: "Learn", generate: "Generate", mode: "How do you want to work?", course: "This topic" };
  const docked: Panel[] = ["inspector", "readings", "tutor"];
  const [rightTab, setRightTab] = useState<"inspector" | "readings" | "tutor">("inspector");
  useEffect(() => { if (s.panel && docked.includes(s.panel)) setRightTab(s.panel as typeof rightTab); }, [s.panel]); // eslint-disable-line react-hooks/exhaustive-deps

  const panelBody = (p: Panel) => p === "parts" ? <PartsPanel /> : p === "inspector" ? <InspectorPanel /> : p === "readings" ? <ReadingsPanel /> : p === "tutor" ? <TutorPanel /> : p === "learn" ? <LearnPanel /> : p === "generate" ? <GeneratePanel /> : null;
  const sheetPanel = s.panel && (wide ? !docked.includes(s.panel) && s.panel !== "parts" : true) ? s.panel : null;

  const dockBtn = (id: string, icon: IconName, label: string, on: boolean, locked: boolean, onClick: () => void) => (
    <button key={id} className="dock-btn" aria-pressed={on} data-locked={locked ? "1" : "0"} onClick={onClick}><Icon name={icon} />{label}{locked && <Icon name="lock" className="lockmark" />}</button>
  );
  const T = TOOLS[s.labType];
  const toolLocked = (t: "wire" | "probe") => !guard({ type: "tool", tool: t }).ok;

  const runLabel = s.run === "editing" ? "Editing" : s.run === "running" ? "Running" : s.run === "paused" ? "Paused" : s.run === "fault" ? "Fault" : "Complete";
  const progressPct = useMemo(() => (s.goalResults.length ? (goalsMet / s.goalResults.length) * 100 : 0), [goalsMet, s.goalResults.length]);

  return (
    <RuntimeContext.Provider value={rt}>
      <div className="lab" data-hide={s.hideControls ? "1" : "0"}>
        <div className="lab-top lab__ui-top">
          <button className="icon-btn" aria-label="Close lab" onClick={close}><Icon name="close" /></button>
          <div className="course-chip"><div className="course-chip__a">{course}</div><div className="course-chip__b">{sub}</div></div>
          <button className="icon-btn" aria-label="Undo" disabled={!s.history.past.length} onClick={() => useLab.getState().undo()}><Icon name="undo" /></button>
          <button className="icon-btn" aria-label="Redo" disabled={!s.history.future.length} onClick={() => useLab.getState().redo()}><Icon name="redo" /></button>
          <button className="icon-btn" aria-label="Open tutor" aria-pressed={s.panel === "tutor"} onClick={() => useLab.getState().setPanel("tutor")}><Icon name="chat" />{s.insight && <span className="pip" />}</button>
          <button className="mode-pill" onClick={() => useLab.getState().setPanel("mode")} aria-label={`Mode: ${MODE_LABEL[s.mode]}. Change mode`}><Icon name="flag" />{MODE_LABEL[s.mode]}</button>
        </div>

        {wide && <aside className="lab-dock-left"><PartsPanel /></aside>}

        <div className="stage-wrap">
          <Stage reduceMotion={profile?.reduceMotion} dataSaver={profile?.dataSaver} />
          <div className="lab__ui">
            {demo && <div className="stage-toast" style={{ top: "auto", bottom: "auto" }} hidden />}
            {s.fault && (
              <div className="fault-banner" role="alert">
                <div className="t-heading">{s.fault.message}</div>
                <div className="row"><button className="btn btn--sm" onClick={() => useLab.getState().undo()}>Undo</button><button className="btn btn--sm" onClick={() => { useLab.getState().reset(); rt.stop(); }}>Reset lab</button><button className="btn btn--sm" onClick={() => useLab.setState({ panel: "tutor" })}>Ask tutor</button><button className="btn btn--sm" onClick={() => useLab.getState().setView("exploded")}>Explode</button></div>
              </div>
            )}
            {!s.fault && s.stageMessage && <div className="stage-toast" role="status">{s.stageMessage.text}</div>}

            {(s.template?.goals.length || (s.mode === "guided" && s.template?.steps.length)) ? (
              <div className="goal-card">
                <div className="goal-card__head">
                  <div className="t-eyebrow">{s.mode === "guided" ? `Step ${Math.min(s.stepState.current + 1, s.template!.steps.length)} of ${s.template!.steps.length}` : `Goals ${goalsMet}/${s.goalResults.length}`}</div>
                  <button className="btn btn--ghost btn--sm" style={{ minHeight: 28, padding: 0 }} aria-expanded={goalsOpen} onClick={() => setGoalsOpen((o) => !o)} aria-label="Toggle goals"><Icon name="chevronDown" size={18} /></button>
                </div>
                {goalsOpen && (s.mode === "guided" && step ? (
                  <>
                    <div className="step-dots">{s.template!.steps.map((x, i) => <span key={x.id} data-on={i <= s.stepState.current ? "1" : "0"} />)}</div>
                    <p className="t-body">{step.instruction}</p>
                    <div className="row" style={{ marginTop: 8 }}>
                      <button className="btn btn--soft btn--sm" onClick={() => { if (step.target) useLab.getState().highlight([], step.target.spec); toast(step.target ? "Highlighted where it goes." : "Try it, or ask the tutor."); }}>Show me</button>
                      <button className="btn btn--ghost btn--sm" onClick={() => toast(step.why ?? "Ask the tutor for the reason.")}>Why?</button>
                    </div>
                  </>
                ) : (
                  <div className="goal-card__list">
                    <Progress value={progressPct} />
                    {s.template!.goals.map((g) => { const r = s.goalResults.find((x) => x.id === g.id); return (
                      <div key={g.id} className="goal-row" data-ok={r?.ok ? "1" : "0"}><Icon name={r?.ok ? "check" : "close"} /><span>{g.label}{!r?.ok && r?.detail ? <> <span className="detail mono">({r.detail})</span></> : null}</span></div>
                    ); })}
                    {s.mode === "goal" && s.actions.length > 0 && s.template!.steps.length > 0 && <p className="hint">Exploring is fine. Goals are still being tracked.</p>}
                  </div>
                ))}
              </div>
            ) : null}

            <div className="rail" aria-label="View and overlays">
              <button className="icon-btn" aria-pressed={s.overlays.flow} onClick={() => useLab.getState().toggleOverlay("flow")} aria-label="Toggle flow"><Icon name="bolt" />Flow</button>
              <button className="icon-btn" aria-pressed={s.view === "exploded"} onClick={() => useLab.getState().setView(s.view === "exploded" ? "bench" : "exploded")} aria-label="Exploded view"><Icon name="explode" />Explode</button>
              <button className="icon-btn" aria-pressed={s.overlays.labels} onClick={() => useLab.getState().toggleOverlay("labels")} aria-label="Toggle labels"><Icon name="tag" />Labels</button>
              <button className="icon-btn" onClick={() => useLab.getState().setView(s.view === "top" ? "bench" : "top")} aria-label="Change view"><Icon name="cube" />{s.view === "top" ? "Top" : "Bench"}</button>
            </div>

            {readouts.length > 0 && <div className="readouts" aria-live="polite">{readouts.map((r) => <div key={r.label} className="row-between"><span className="t-muted">{r.label}</span><span className="mono" data-bad={r.bad ? "1" : "0"}>{r.value}</span></div>)}</div>}

            <div className="sim-controls">
              <span className="state" data-s={s.run}>{runLabel}</span>
              <button className="icon-btn" aria-label="Reset simulation" onClick={() => rt.stop()}><Icon name="reset" /></button>
              <button className="icon-btn icon-btn--accent" style={{ background: "var(--accent)" }} aria-label={s.run === "running" ? "Pause" : "Run"} onClick={() => (s.run === "running" ? rt.pause() : rt.play())}><Icon name={s.run === "running" ? "pause" : "play"} /></button>
              <button className="speed-btn" aria-label={`Speed ${s.speed}x`} onClick={() => useLab.setState({ speed: s.speed === 1 ? 2 : s.speed === 2 ? 5 : 1 })}>{s.speed}×</button>
            </div>

            {s.placing && <div className="placing-hint">Tap the stage to place <button className="btn btn--sm" style={{ background: "rgba(255,255,255,.2)", color: "#fff" }} onClick={() => useLab.getState().setPlacing(null)}>Cancel</button></div>}

            {sel && !s.placing && (
              <div className="context-bar" role="toolbar" aria-label="Selected part">
                <span className="chipv">{sel.label ?? sel.type}</span>
                <button className="icon-btn" aria-label="Edit values" onClick={() => useLab.setState({ panel: "inspector" })}><Icon name="sliders" /></button>
                <button className="icon-btn" aria-label="Rotate" onClick={() => useLab.getState().rotateSelected(90)}><Icon name="rotate" /></button>
                <button className="icon-btn" aria-label="Duplicate" onClick={() => useLab.getState().duplicateSelected()}><Icon name="copy" /></button>
                <button className="icon-btn" aria-label="Delete" onClick={() => useLab.getState().removeSelected()}><Icon name="trash" /></button>
                <button className="icon-btn" aria-label="Learn about this part" onClick={() => useLab.setState({ learnSpecId: sel.spec, panel: "learn" })}><Icon name="help" /></button>
              </div>
            )}

            <InsightBubble />
            <InstrumentLayer />

            <div className="dock"><div className="dock__inner" role="toolbar" aria-label="Tools">
              {dockBtn("select", "cursor", T.select, s.tool === "select" && !s.panel, false, () => { pickTool("select"); useLab.setState({ panel: null }); })}
              {dockBtn("wire", "wire", T.wire, s.tool === "wire", toolLocked("wire"), () => pickTool("wire"))}
              {dockBtn("probe", "probe", T.probe, s.tool === "probe", toolLocked("probe"), () => pickTool("probe"))}
              {dockBtn("parts", "plus", "Parts", s.panel === "parts", false, () => (wide ? null : useLab.getState().setPanel("parts")))}
            </div></div>
          </div>
        </div>

        {wide && (
          <aside className="lab-dock-right">
            <div className="tabs" role="tablist" style={{ marginBottom: 12 }}>
              {(["inspector", "readings", "tutor"] as const).map((t) => <button key={t} role="tab" className="tab" aria-selected={rightTab === t} onClick={() => { setRightTab(t); useLab.setState({ panel: null }); }}>{t[0].toUpperCase() + t.slice(1)}</button>)}
            </div>
            {panelBody(rightTab)}
          </aside>
        )}

        <Sheet open={!!sheetPanel && !(wide && sheetPanel === "parts")} onClose={() => useLab.setState({ panel: null })} title={sheetPanel ? panelTitle[sheetPanel] : undefined}>
          {sheetPanel === "mode" ? (
            <div className="stack">
              {(["guided", "goal", "sandbox"] as LabMode[]).map((m) => (
                <button key={m} className="option" aria-pressed={s.mode === m} onClick={() => { useLab.getState().setMode(m); }}>
                  <span className="option__icon"><Icon name={m === "guided" ? "list" : m === "goal" ? "target" : "cube"} /></span>
                  <span><span className="t-heading">{MODE_LABEL[m]}</span><br /><span className="t-body t-muted">{m === "guided" ? "Steps in order. Parts and actions outside the current step are locked, with a reason." : m === "goal" ? "Build and experiment freely. Goals update live as your lab changes." : "No goals, every part. Nothing here is scored."}</span></span>
                </button>
              ))}
              {!demo && s.sceneId && <button className="btn btn--soft btn--block" onClick={branch}><Icon name="branch" /> Experiment freely (opens a copy)</button>}
              <p className="hint">Switching never loses work. Your course lab stays untouched when you experiment on a copy.</p>
            </div>
          ) : sheetPanel === "course" ? (
            <div className="stack-sm">{s.course && <p className="t-body">{s.course.curriculumTitle ?? ""} · {s.course.courseTitle} · {s.course.topicTitle}</p>}{s.template?.steps.map((x, i) => <p key={x.id} className="t-body">{i + 1}. {x.instruction}</p>)}</div>
          ) : sheetPanel ? panelBody(sheetPanel) : null}
        </Sheet>

        {showCompletion && (
          <div className="completion" role="dialog" aria-label="Lab complete">
            <div className="completion__card">
              <div className="t-eyebrow">Lab complete</div>
              <h2 className="t-display" style={{ margin: "4px 0 12px" }}>{s.course?.topicTitle ?? s.title}</h2>
              <div className="list" style={{ marginBottom: 12 }}>{(s.template?.goals ?? []).map((g) => <div key={g.id} className="list-item" style={{ minHeight: 48 }}><Icon name={s.goalResults.find((r) => r.id === g.id)?.ok ? "check" : "close"} /><span className="t-body">{g.label}</span></div>)}</div>
              <p className="t-body t-muted">Logged {s.readings.length} reading{s.readings.length === 1 ? "" : "s"}. {s.mode === "sandbox" ? "" : "Progress and XP were updated."}</p>
              <label className="field" style={{ margin: "12px 0" }}><span className="label">Notes for your report</span><textarea className="textarea" value={notes} onChange={(e) => setNotes(e.target.value)} /></label>
              <div className="stack-sm">
                <button className="btn btn--primary btn--block" onClick={() => buildReport({ title: s.course?.topicTitle ?? s.title, course: s.course?.courseTitle, labType: s.labType, scene: s.scene, goals: s.template?.goals ?? [], results: s.goalResults, readings: s.readings, notes, brand: BRAND.name })}><Icon name="doc" /> Generate lab report (PDF)</button>
                {!demo && <button className="btn btn--soft btn--block" onClick={branch}>Keep experimenting (sandbox copy)</button>}
                <button className="btn btn--ghost btn--block" onClick={() => { setShowCompletion(false); if (!demo) close(); }}>{demo ? "Close" : "Back to course"}</button>
              </div>
            </div>
          </div>
        )}
      </div>
    </RuntimeContext.Provider>
  );
}
