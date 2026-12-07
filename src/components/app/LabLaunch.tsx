"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Icon, type IconName } from "@/components/Icon";
import { useToast } from "@/components/Toast";
import { createScene } from "@/lib/labs";
import { importDemoScene, loadDemo } from "@/lib/demo";
import { LAB_LABEL } from "@/lib/types";
import type { LabType } from "@/lab/types";

const TYPES: { type: LabType; icon: IconName; blurb: string }[] = [
  { type: "electronics", icon: "bolt", blurb: "Build circuits, measure with a multimeter and oscilloscope." },
  { type: "structural", icon: "layers", blurb: "Frames and trusses: loads, supports, deflection, stress." },
  { type: "mechanical", icon: "gear", blurb: "Gears, shafts, springs and linkages in motion." },
];

export default function LabLaunch() {
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [hasDemo, setHasDemo] = useState(false);
  useEffect(() => { setHasDemo(!!loadDemo()?.scene.parts.length); }, []);

  async function start(type: LabType) {
    setBusy(type);
    try { router.push(`/lab/${await createScene({ labType: type, mode: "sandbox", title: `${LAB_LABEL[type]} sandbox` })}`); }
    catch (e) { toast(e instanceof Error ? e.message : "Could not start the lab"); setBusy(null); }
  }
  async function importDemo() {
    setBusy("demo");
    try { const id = await importDemoScene(); if (id) router.push(`/lab/${id}`); else setBusy(null); }
    catch (e) { toast(e instanceof Error ? e.message : "Could not import the demo"); setBusy(null); }
  }

  return (
    <div className="stack">
      {hasDemo && (
        <div className="banner"><span className="grow"><b>Your demo lab is waiting.</b><br /><span className="t-body t-muted">Save what you built before signing up.</span></span><button className="btn btn--primary btn--sm" disabled={!!busy} onClick={importDemo}>Save it</button></div>
      )}
      {TYPES.map((t) => (
        <button key={t.type} className="card card--link row" style={{ textAlign: "left", width: "100%" }} disabled={!!busy} onClick={() => start(t.type)}>
          <span className="avatar"><Icon name={t.icon} /></span>
          <span className="grow"><span className="list-title">{LAB_LABEL[t.type]} sandbox</span><span className="list-sub" style={{ display: "block" }}>{t.blurb}</span></span>
          {busy === t.type ? <span className="spinner" /> : <Icon name="chevronRight" />}
        </button>
      ))}
      <div className="card row" style={{ opacity: 0.7 }}><span className="avatar"><Icon name="help" /></span><span className="grow"><span className="list-title">Medical</span><span className="list-sub" style={{ display: "block" }}>Coming later</span></span><span className="badge">Soon</span></div>
    </div>
  );
}
