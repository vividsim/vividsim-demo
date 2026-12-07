"use client";
import { useMemo } from "react";
import { useLab } from "@/lab/store";
import { Icon } from "@/components/ui-icons";
import { TrustBadge } from "@/components/ui";
import { formatValue, posToValue, snapSeries, valueToPos } from "./util";
import type { EditableT } from "@/lab/specSchema";
import { reportItem } from "@/lib/components";
import { useToast } from "@/components/Toast";

const MEMBER_FIELDS: { key: string; label: string; unit: string; min: number; max: number; log: boolean; scale: number }[] = [
  { key: "A", label: "Cross-section area", unit: "cm²", min: 1e-5, max: 1e-1, log: true, scale: 1e4 },
  { key: "yield", label: "Yield stress", unit: "MPa", min: 50e6, max: 1000e6, log: false, scale: 1e-6 },
];

function Slider({ e, value, onChange }: { e: Pick<EditableT, "key" | "label" | "unit" | "min" | "max" | "log" | "series" | "step" | "displayScale">; value: number; onChange: (v: number) => void }) {
  return (
    <label className="field">
      <span className="row-between"><span className="label">{e.label}</span><span className="mono t-heading">{formatValue(value, e.unit, e.displayScale ?? 1)}</span></span>
      <input type="range" min={0} max={1000} value={Math.round(valueToPos(value, e) * 1000)} aria-label={e.label} onChange={(ev) => onChange(posToValue(Number(ev.target.value) / 1000, e))} />
    </label>
  );
}

export default function InspectorPanel() {
  const { selection, selectedConn, scene, specs, snapshot, labType } = useLab();
  const toast = useToast();
  const part = scene.parts.find((p) => p.id === selection[0]);
  const conn = scene.connections.find((c) => c.id === selectedConn);
  const spec = part ? specs[part.spec] : undefined;
  const st = part ? snapshot?.parts[part.id] : undefined;

  const health = useMemo(() => { const r = st?.values.limitRatio; return r === undefined || !isFinite(r) ? null : r; }, [st]);

  if (conn) {
    const f = snapshot?.connections[conn.id];
    return (
      <div className="panel">
        <div className="t-title">{conn.kind === "member" ? "Member" : conn.kind === "wire" ? "Wire" : conn.kind[0].toUpperCase() + conn.kind.slice(1)}</div>
        <p className="t-body t-muted">{conn.a.part}.{conn.a.pin} → {conn.b.part}.{conn.b.pin}</p>
        {conn.kind === "member" && (
          <div className="stack" style={{ marginTop: 16 }}>
            <label className="check"><input type="checkbox" checked={conn.params.pinned !== false} onChange={(e) => useLab.getState().commit({ t: "set_conn_param", id: conn.id, key: "pinned", from: conn.params.pinned ?? true, to: e.target.checked })} /> Pinned ends (truss member)</label>
            {MEMBER_FIELDS.map((m) => <Slider key={m.key} e={{ ...m, series: "none", displayScale: m.scale }} value={Number(conn.params[m.key] ?? (m.key === "A" ? 1e-3 : 250e6))} onChange={(v) => useLab.getState().commit({ t: "set_conn_param", id: conn.id, key: m.key, from: conn.params[m.key] ?? null, to: v })} />)}
            {f && <div className="card"><div className="row-between"><span>Axial force</span><span className="mono">{formatValue(f.values.force ?? 0, "N")}</span></div><div className="row-between"><span>Stress</span><span className="mono">{formatValue((f.values.stress ?? 0) / 1e6, "MPa")}</span></div><div className="row-between"><span>Utilisation</span><span className="mono">{Math.round((f.values.utilization ?? 0) * 100)}%</span></div></div>}
          </div>
        )}
        <button className="btn btn--soft btn--block mt-4" onClick={() => useLab.getState().removeSelected()}><Icon name="trash" /> Delete</button>
      </div>
    );
  }
  if (!part) return <div className="panel"><p className="t-body t-muted">Select a part to see and edit its values.</p></div>;

  const edit = (e: EditableT, v: number) => useLab.getState().setParam(part.id, e.key, v);
  return (
    <div className="panel">
      <div className="row-between" style={{ marginBottom: 4 }}>
        <div><div className="t-title">{part.label ?? part.id} · {spec?.name ?? part.type}</div><div className="t-caption t-muted">{spec?.category ?? part.type}</div></div>
        {spec && <TrustBadge status={spec.status} />}
      </div>
      <div className="stack" style={{ marginTop: 16 }}>
        {spec?.editable.map((e) => <Slider key={e.key} e={e} value={Number(part.params[e.key] ?? e.min)} onChange={(v) => edit(e, e.series !== "none" ? snapSeries(v, e.series) : v)} />)}
        {spec && spec.editable.length === 0 && <p className="t-body t-muted">This part has no adjustable values.</p>}
        {typeof part.params.closed === "boolean" && <label className="check"><input type="checkbox" checked={!!part.params.closed} onChange={(e) => useLab.getState().setParam(part.id, "closed", e.target.checked)} /> Switch closed</label>}
      </div>
      {st && (
        <div className="card" style={{ marginTop: 16 }} aria-live="polite">
          <div className="t-eyebrow" style={{ marginBottom: 8 }}>What if — live</div>
          {Object.entries(st.values).filter(([k]) => ["v", "i", "p", "rpm", "torque", "force", "stress", "u", "ux", "uy", "lit"].includes(k)).slice(0, 5).map(([k, v]) => <div key={k} className="row-between"><span className="t-muted">{k}</span><span className="mono">{+v.toPrecision(3)}</span></div>)}
          {health !== null && (
            <div style={{ marginTop: 12 }}>
              <div className="row-between t-caption"><span>Health</span><span>{Math.round(health * 100)}% of rating {health > 1 ? "· over limit" : ""}</span></div>
              <div className="progress progress--thick"><span style={{ width: `${Math.min(100, health * 100)}%`, background: health > 1 ? "var(--fault)" : health > 0.8 ? "var(--caution)" : "var(--success)" }} /></div>
            </div>
          )}
          {st.status !== "ok" && <p className="error-text" style={{ marginTop: 8 }}>{st.status === "fault" ? "This part has failed." : "Close to its limit."}</p>}
        </div>
      )}
      <div className="row wrap" style={{ marginTop: 16 }}>
        <button className="btn btn--soft btn--sm" onClick={() => { useLab.setState({ learnSpecId: part.spec, panel: "learn" }); }}><Icon name="help" size={18} /> Learn</button>
        <button className="btn btn--soft btn--sm" onClick={() => useLab.getState().rotateSelected(90)}><Icon name="rotate" size={18} /> Rotate</button>
        <button className="btn btn--soft btn--sm" onClick={() => useLab.getState().duplicateSelected()}><Icon name="copy" size={18} /> Duplicate</button>
        <button className="btn btn--soft btn--sm" onClick={() => useLab.getState().removeSelected()}><Icon name="trash" size={18} /> Delete</button>
        {spec && spec.status !== "verified" && <button className="btn btn--ghost btn--sm" onClick={async () => { try { await reportItem({ type: "component", id: part.spec }, "Incorrect or inappropriate"); toast("Report sent. Thank you."); } catch (e) { toast((e as Error).message, true); } }}>Report</button>}
      </div>
      <p className="hint" style={{ marginTop: 8 }}>Changes can be undone. Lab: {labType}.</p>
    </div>
  );
}
