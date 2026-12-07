"use client";
import { useState } from "react";
import dynamic from "next/dynamic";
import { useLab } from "@/lab/store";
import { Icon } from "@/components/ui-icons";
import { TrustBadge } from "@/components/ui";
import { generateComponent } from "@/lib/aiClient";
import { saveComponent, submitForReview } from "@/lib/components";
import type { ComponentSpecT } from "@/lab/specSchema";
import type { ComponentRow } from "@/lib/types";
import { useToast } from "@/components/Toast";

const SpecPreview = dynamic(() => import("@/lab/three/SpecPreview"), { ssr: false });
const EXAMPLES: Record<string, string[]> = {
  electronics: ["A 100 µF electrolytic capacitor, 25 V, radial leads", "A 10 kΩ potentiometer", "A blue 5 mm LED"],
  structural: ["A steel I-beam 3 m", "A pin support", "A 5 kN point load"],
  mechanical: ["A spur gear 20 teeth, module 2", "A flywheel 0.05 kg·m²", "A DC motor 1500 rpm"],
};

export default function GeneratePanel() {
  const labType = useLab((s) => s.labType);
  const toast = useToast();
  const [prompt, setPrompt] = useState("");
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<{ spec?: ComponentSpecT; checks: { label: string; ok: boolean; note?: string }[]; match?: ComponentRow; error?: string } | null>(null);
  const [saved, setSaved] = useState<ComponentRow | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function run(forceNew = false) {
    setBusy(true); setErr(null); setRes(null); setSaved(null);
    try { setRes(await generateComponent({ prompt, labType, forceNew })); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  }
  async function save(then?: "place" | "submit") {
    if (!res?.spec) return;
    try {
      const row = saved ?? (await saveComponent(res.spec));
      setSaved(row);
      useLab.getState().registerSpecs([{ ...row.spec, status: row.status }]);
      if (then === "submit") { await submitForReview(row.id); toast("Submitted for review."); }
      else if (then === "place") useLab.getState().setPlacing(row.spec.id);
      else toast("Saved to your library.");
    } catch (e) { toast((e as Error).message, true); }
  }
  const spec = res?.spec ?? res?.match?.spec;
  return (
    <div className="panel">
      <div className="row-between" style={{ marginBottom: 8 }}><div className="t-title">Generate a component</div><TrustBadge status={res?.match ? "verified" : "unverified"} /></div>
      <textarea className="textarea" value={prompt} onChange={(e) => setPrompt(e.target.value)} placeholder="Describe the part in a sentence" aria-label="Describe the part" maxLength={400} />
      <div className="chips hide-scroll" style={{ margin: "8px 0 12px" }}>{(EXAMPLES[labType] ?? []).map((x) => <button key={x} className="chip chip--outline" onClick={() => setPrompt(x)}>{x}</button>)}</div>
      <div className="row-between" style={{ marginBottom: 12 }}><span className="badge badge--neutral">Lab type: {labType}</span><button className="btn btn--primary" disabled={busy || prompt.trim().length < 3} onClick={() => run(false)}>{busy ? <span className="spinner" /> : <><Icon name="sparkle" size={18} /> Generate</>}</button></div>
      {err && <p className="error-text" role="alert">{err}</p>}
      {res?.error && <p className="error-text" role="alert">{res.error}</p>}
      {res?.match && (
        <div className="card card--accent"><div className="t-heading">Already in the library</div><p className="t-body">{res.match.spec.name} · Verified</p>
          <div className="row" style={{ marginTop: 8 }}><button className="btn btn--primary btn--sm grow" onClick={() => { useLab.getState().registerSpecs([{ ...res.match!.spec, status: "verified" }]); useLab.getState().setPlacing(res.match!.spec.id); }}>Use it</button><button className="btn btn--soft btn--sm grow" onClick={() => run(true)}>Generate anyway</button></div></div>
      )}
      {res && res.checks.length > 0 && (
        <ul className="checks" aria-label="Checks">{res.checks.map((c) => <li key={c.label} data-ok={c.ok ? "1" : "0"}><Icon name={c.ok ? "check" : "alert"} size={18} /> {c.label}{c.note ? <span className="t-muted"> · {c.note}</span> : null}</li>)}</ul>
      )}
      {spec && !res?.match && (
        <div style={{ marginTop: 12 }}>
          <SpecPreview spec={spec} height={200} />
          <p className="t-body" style={{ margin: "8px 0" }}>{spec.info.summary}</p>
          <div className="row wrap"><button className="btn btn--primary grow" onClick={() => save("place")}>Add to bench</button><button className="btn btn--soft grow" onClick={() => save()}>Save to Library</button><button className="btn btn--soft grow" onClick={() => save("submit")}>Submit for review</button></div>
          <p className="hint" style={{ marginTop: 8 }}>Unverified components work for you, and are labelled for others until a reviewer checks them.</p>
        </div>
      )}
    </div>
  );
}
