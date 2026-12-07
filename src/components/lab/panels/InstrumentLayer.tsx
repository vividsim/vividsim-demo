"use client";
import { useEffect, useRef, useState } from "react";
import { useLab } from "@/lab/store";
import { useRuntime } from "@/lab/runtime/context";
import type { ProbeKind, ProbeRequest } from "@/lab/types";

type Mode = "V" | "A" | "Ω";
const kindOf: Record<Mode, ProbeKind> = { V: "voltage", A: "current", Ω: "resistance" };
const unitOf: Record<string, string> = { voltage: "V", current: "A", resistance: "Ω", force: "N", stress: "Pa", displacement: "m", reaction: "N", rpm: "rpm", torque: "N·m", position: "m" };

/** Floating instrument widget. Instruments are scene parts of kind 'instrument' that the engines ignore; they read the sim through probes. */
export default function InstrumentLayer() {
  const { scene, specs, selection, probePick, labType, tool } = useLab();
  const rt = useRuntime();
  const inst = scene.parts.find((p) => selection.includes(p.id) && specs[p.spec]?.kind === "instrument") ?? scene.parts.find((p) => specs[p.spec]?.kind === "instrument" && tool === "probe");
  const [mode, setMode] = useState<Mode>("V");
  const [leads, setLeads] = useState<{ a?: { part: string; pin?: string; conn?: string }; b?: { part: string; pin?: string; conn?: string } }>({});
  const [value, setValue] = useState<number | null>(null);
  const [pos, setPos] = useState({ x: 16, y: 120 });
  const drag = useRef<{ dx: number; dy: number } | null>(null);
  const next = useRef<"a" | "b">("a");

  useEffect(() => {
    if (!probePick || !inst) return;
    setLeads((l) => ({ ...l, [next.current]: probePick }));
    next.current = next.current === "a" ? "b" : "a";
    useLab.getState().highlight([probePick.part], undefined, 2500);
    useLab.getState().setProbePick(null);
  }, [probePick, inst]);

  const request = (): { req: ProbeRequest; label: string; unit: string } | null => {
    if (!inst) return null;
    if (labType === "electronics") {
      const kind = kindOf[mode];
      if (kind === "current") { const p = leads.a?.part; return p ? { req: { id: "m", kind, part: p }, label: `Through ${scene.parts.find((x) => x.id === p)?.label ?? p}`, unit: "A" } : null; }
      if (!leads.a?.pin || !leads.b?.pin) return null;
      const na = scene.parts.find((x) => x.id === leads.a!.part)?.label ?? leads.a.part, nb = scene.parts.find((x) => x.id === leads.b!.part)?.label ?? leads.b.part;
      return { req: { id: "m", kind, a: { part: leads.a.part, pin: leads.a.pin }, b: { part: leads.b.part, pin: leads.b.pin } }, label: `${na}.${leads.a.pin} → ${nb}.${leads.b.pin}`, unit: unitOf[kind] };
    }
    const target = leads.a;
    if (!target) return null;
    const t = inst.type;
    const kind: ProbeKind = labType === "structural" ? (t === "strain-gauge" ? "stress" : t === "displacement-probe" ? "displacement" : target.conn ? "force" : "reaction") : t === "torque-meter" ? "torque" : t === "force-gauge" ? "position" : "rpm";
    return { req: { id: "m", kind, part: target.part, conn: target.conn }, label: scene.parts.find((x) => x.id === target.part)?.label ?? target.part, unit: unitOf[kind] };
  };

  useEffect(() => {
    if (!inst) return;
    let live = true;
    const tick = async () => { const r = request(); if (!r) { setValue(null); return; } const v = await rt.probe([r.req]); if (live) setValue(Number.isFinite(v.m) ? v.m : null); };
    tick();
    const id = setInterval(tick, 250);
    return () => { live = false; clearInterval(id); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inst?.id, mode, leads, labType]);

  if (!inst) return null;
  const spec = specs[inst.spec];
  const r = request();
  return (
    <div className="instrument" style={{ left: pos.x, top: pos.y }} role="group" aria-label={spec?.name ?? "Instrument"}>
      <div className="instrument__bar" onPointerDown={(e) => { drag.current = { dx: e.clientX - pos.x, dy: e.clientY - pos.y }; (e.target as HTMLElement).setPointerCapture(e.pointerId); }} onPointerMove={(e) => drag.current && setPos({ x: Math.max(0, e.clientX - drag.current.dx), y: Math.max(0, e.clientY - drag.current.dy) })} onPointerUp={() => (drag.current = null)}>
        <span className="t-caption">{inst.label ?? spec?.name}</span><span className="t-caption t-muted">drag</span>
      </div>
      {labType === "electronics" && <div className="chips" style={{ margin: "8px 0" }}>{(["V", "A", "Ω"] as Mode[]).map((m) => <button key={m} className="chip" aria-pressed={mode === m} onClick={() => setMode(m)}>{m}</button>)}</div>}
      <div className="instrument__screen mono" aria-live="polite">{value === null ? "— — —" : `${+value.toPrecision(4)} ${r?.unit ?? ""}`}</div>
      <div className="t-caption t-muted" style={{ margin: "6px 0" }}>{r ? r.label : labType === "electronics" && mode !== "A" ? "Use the Probe tool: tap two pins" : "Use the Probe tool: tap a part"}</div>
      <div className="row">
        <button className="btn btn--soft btn--sm grow" onClick={() => { setLeads({}); next.current = "a"; useLab.getState().setTool("probe"); }}>Reset leads</button>
        <button className="btn btn--primary btn--sm grow" disabled={!r || value === null} onClick={() => r && value !== null && useLab.getState().logReading({ kind: r.req.kind, point: r.label, a: r.req.a, b: r.req.b, part: r.req.part, conn: r.req.conn, value, unit: r.unit })}>Log</button>
      </div>
    </div>
  );
}
