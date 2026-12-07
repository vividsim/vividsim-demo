"use client";
import { useMemo } from "react";
import SpecPreview from "@/lab/three/SpecPreview";
import { validateSpec } from "@/lab/validator";
import { LAB_LABEL, type ComponentRow } from "@/lib/types";
import Decision from "./Decision";

export default function ReviewComponent({ item }: { item: ComponentRow }) {
  const v = useMemo(() => validateSpec(item.spec, { labType: item.lab_type }), [item]);
  return (
    <article className="card stack">
      <div className="row wrap"><div className="t-heading grow">{item.name}</div><span className="chip chip--outline">{LAB_LABEL[item.lab_type]}</span><span className="chip chip--outline">{item.kind}</span><span className="chip chip--outline">v{item.version}</span></div>
      <SpecPreview spec={item.spec} height={220} autoRotate showPins />
      <p className="t-body">{item.spec.info.summary}</p>
      <div><div className="t-eyebrow" style={{ marginBottom: 6 }}>Automated checks</div>
        <ul className="stack" style={{ listStyle: "none", padding: 0, margin: 0 }}>{v.checks.map((c, i) => <li key={i} className="t-body">{c.ok ? "Pass" : "Fail"} · {c.label}{c.note ? ` (${c.note})` : ""}</li>)}</ul>
        {v.issues.length > 0 && <ul className="stack" style={{ margin: "8px 0 0", paddingLeft: 20 }}>{v.issues.map((i, k) => <li key={k} className="t-body">{i.path}: {i.message}</li>)}</ul>}
      </div>
      <details><summary className="t-body">Model, pins and editable fields</summary><pre className="t-caption" style={{ overflow: "auto", maxHeight: 280 }}>{JSON.stringify({ model: item.spec.model, pins: item.spec.pins, editable: item.spec.editable }, null, 2)}</pre></details>
      <Decision rpc="review_component" id={item.id} approveLabel="Verify" approveValue="verified" />
    </article>
  );
}
