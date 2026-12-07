"use client";
import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { useLab } from "@/lab/store";
import { TrustBadge } from "@/components/ui";
import { fetchComponentBySlugOrId } from "@/lib/components";
import type { ComponentSpecT } from "@/lab/specSchema";

const SpecPreview = dynamic(() => import("@/lab/three/SpecPreview"), { ssr: false });

export default function LearnPanel() {
  const id = useLab((s) => s.learnSpecId);
  const cached = useLab((s) => (id ? s.specs[id] : undefined));
  const [spec, setSpec] = useState<ComponentSpecT | null>(cached ?? null);
  const [explode, setExplode] = useState(0);
  const [layer, setLayer] = useState<{ name: string; description?: string } | null>(null);

  useEffect(() => {
    setLayer(null); setExplode(0);
    if (cached) { setSpec(cached); return; }
    if (!id) return;
    fetchComponentBySlugOrId(id).then((r) => r && setSpec(r.spec));
  }, [id, cached]);

  if (!spec) return <div className="panel"><div className="spinner" /></div>;
  return (
    <div className="panel">
      <div className="row-between" style={{ marginBottom: 12 }}>
        <div><div className="t-title">{spec.name}</div><div className="t-caption t-muted">{spec.kind === "instrument" ? "Instrument" : spec.category ?? "Component"}</div></div>
        <TrustBadge status={spec.status} />
      </div>
      <SpecPreview spec={spec} exploded={explode} height={220} autoRotate={explode === 0} onLayerTap={setLayer} />
      <label className="field" style={{ marginTop: 12 }}>
        <span className="label">Take apart</span>
        <input type="range" min={0} max={1} step={0.01} value={explode} onChange={(e) => setExplode(Number(e.target.value))} aria-label="Exploded view" />
      </label>
      {layer && <div className="card card--accent" style={{ marginTop: 12 }}><div className="t-heading">{layer.name}</div><p className="t-body">{layer.description ?? "A layer of this part."}</p></div>}
      <p className="t-body" style={{ marginTop: 12 }}>{spec.info.summary}</p>
      {spec.info.howItWorks && <><h3 className="t-heading mt-4">How it works</h3><p className="t-body">{spec.info.howItWorks}</p></>}
      {spec.info.howToUse && <><h3 className="t-heading mt-4">How to use it</h3><p className="t-body">{spec.info.howToUse}</p></>}
      {spec.info.uses.length > 0 && <><h3 className="t-heading mt-4">Used for</h3><ul className="bullets">{spec.info.uses.map((u) => <li key={u}>{u}</li>)}</ul></>}
      <div className="row" style={{ marginTop: 16 }}>
        <button className="btn btn--soft grow" onClick={() => setExplode(0)}>Reassemble</button>
        <button className="btn btn--primary grow" onClick={() => { useLab.getState().registerSpecs([spec]); useLab.getState().setPlacing(spec.id); }}>Use in lab</button>
      </div>
    </div>
  );
}
