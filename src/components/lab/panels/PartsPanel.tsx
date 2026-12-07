"use client";
import { useEffect, useMemo, useState } from "react";
import { useLab } from "@/lab/store";
import { Icon } from "@/components/ui-icons";
import { Empty, TrustBadge } from "@/components/ui";
import { fetchComponents } from "@/lib/components";
import type { ComponentRow } from "@/lib/types";
import { FILTERS, lockReason } from "./util";
import { useToast } from "@/components/Toast";

export default function PartsPanel() {
  const { labType, mode, template, stepState, specs, registerSpecs } = useLab();
  const toast = useToast();
  const [tab, setTab] = useState<"components" | "instruments" | "mine">("components");
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState("all");
  const [rows, setRows] = useState<ComponentRow[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let live = true;
    setRows(null); setErr(null);
    const t = setTimeout(() => {
      fetchComponents(labType, { kind: tab === "instruments" ? "instrument" : tab === "components" ? "component" : undefined, q: q || undefined, mineOnly: tab === "mine" })
        .then((r) => { if (!live) return; setRows(r); registerSpecs(r.map((x) => ({ ...x.spec, status: x.status }))); })
        .catch((e: Error) => live && setErr(e.message));
    }, q ? 250 : 0);
    return () => { live = false; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [labType, tab, q, tick]);

  const shown = useMemo(() => (rows ?? []).filter((r) => FILTERS[labType].find((f) => f.id === filter)!.match(r.spec)), [rows, filter, labType]);
  const step = template?.steps[stepState.current];
  const goalFirst = new Set(template?.allowedParts ?? []);
  const ordered = mode === "goal" ? [...shown].sort((a, b) => Number(goalFirst.has(b.spec.id)) - Number(goalFirst.has(a.spec.id))) : shown;

  return (
    <div className="panel">
      <div className="tabs" role="tablist" style={{ marginBottom: 12 }}>
        {(["components", "instruments", "mine"] as const).map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} className="tab" onClick={() => setTab(t)}>{t === "mine" ? "Mine" : t[0].toUpperCase() + t.slice(1)}</button>
        ))}
      </div>
      <input className="input" placeholder="Search parts" aria-label="Search parts" value={q} onChange={(e) => setQ(e.target.value)} style={{ marginBottom: 12 }} />
      {tab !== "instruments" && (
        <div className="chips hide-scroll" style={{ marginBottom: 12 }}>
          {FILTERS[labType].map((f) => <button key={f.id} className="chip" aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>{f.label}</button>)}
        </div>
      )}
      {err && <div className="card" role="alert"><p className="error-text">{err}</p><button className="btn btn--soft btn--sm mt-2" onClick={() => setTick((n) => n + 1)}>Try again</button></div>}
      {!err && rows === null && <div className="part-grid">{[0, 1, 2, 3, 4, 5].map((i) => <div key={i} className="part-card part-card--skeleton" />)}</div>}
      {!err && rows !== null && (
        <div className="part-grid">
          {ordered.map((r) => {
            const lock = lockReason({ mode, specId: r.spec.id, allowedParts: template?.allowedParts, stepAllow: step?.allow?.parts });
            const swatch = r.spec.parts[0]?.color ?? "#cccccc";
            return (
              <div key={r.id} className="part-card" data-locked={lock ? "1" : "0"}>
                <button className="part-card__main" onClick={() => (lock ? toast(lock) : useLab.getState().setPlacing(r.spec.id))} aria-label={`Add ${r.spec.name}`}>
                  <span className="part-card__swatch" style={{ background: swatch }}>{lock && <Icon name="lock" size={18} />}</span>
                  <span className="part-card__name">{r.spec.name}</span>
                  <span className="part-card__sub">{r.spec.subtitle ?? r.spec.category ?? ""}</span>
                </button>
                <span className={`dot dot--${r.status === "rejected" ? "unverified" : r.status} part-card__dot`} title={r.status} />
                <button className="part-card__help" aria-label={`Learn about ${r.spec.name}`} onClick={() => { useLab.setState({ learnSpecId: r.spec.id }); useLab.getState().registerSpecs([r.spec]); useLab.setState({ panel: "learn" }); }}><Icon name="help" size={16} /></button>
              </div>
            );
          })}
          {tab !== "instruments" && (
            <button className="part-card part-card--generate" onClick={() => useLab.setState({ panel: "generate" })}>
              <span className="part-card__swatch part-card__swatch--ai"><Icon name="sparkle" size={22} /></span>
              <span className="part-card__name">Generate with AI</span>
              <span className="part-card__sub">Describe a part</span>
            </button>
          )}
        </div>
      )}
      {!err && rows !== null && ordered.length === 0 && (
        <Empty icon="cube" title={tab === "mine" ? "You haven't made any parts yet" : q ? "No parts match your search" : "No parts yet"} body={tab === "mine" ? "Generate a part with AI and it will show up here." : "An admin needs to add the component library, or you can generate your own part."} />
      )}
      <p className="hint" style={{ marginTop: 12 }}>{Object.keys(specs).length ? "Tap a part, then tap the stage to place it. ? explains a part first." : ""}</p>
    </div>
  );
}
