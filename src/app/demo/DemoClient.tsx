"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { BRAND } from "@/config/brand";
import { useLab } from "@/lab/store";
import LabShell from "@/components/lab/shell/LabShell";
import { createClient } from "@/lib/supabase/client";
import { saveDemoForSignup } from "@/lib/demo";
import { emptyScene, LAB_TYPES, type LabType } from "@/lab/types";
import { LAB_LABEL } from "@/lib/types";
import { fetchComponents } from "@/lib/components";

/** Sandbox with no account. The scene lives in this browser only; it is offered for saving at sign-up. */
export default function DemoClient() {
  const router = useRouter();
  const [type, setType] = useState<LabType | null>(null);

  useEffect(() => {
    if (!type) return;
    const key = `demo:${type}`;
    let scene = emptyScene(type);
    try { const raw = localStorage.getItem(key); if (raw) scene = JSON.parse(raw); } catch { /* ignore */ }
    useLab.getState().load({ sceneId: `demo-${type}`, labType: type, mode: "sandbox", title: "Demo lab", scene });
    fetchComponents(type).then((rows) => useLab.getState().registerSpecs(rows.map((r) => ({ ...r.spec, status: r.status })))).catch(() => {});
    const unsub = useLab.subscribe((s, o) => { if (s.scene !== o.scene) { try { localStorage.setItem(key, JSON.stringify(s.scene)); } catch { /* ignore */ } } });
    return unsub;
  }, [type]);

  useEffect(() => { createClient().auth.getUser().then(({ data }) => { if (data.user) router.replace("/lab"); }); }, [router]);

  if (!type) {
    return (
      <main className="auth">
        <div className="stack">
          <p className="t-eyebrow">{BRAND.name}</p>
          <h1 className="t-display">Try a demo lab</h1>
          <p className="t-body t-muted">No account needed. Nothing is saved to our servers. You can keep your work when you sign up.</p>
        </div>
        <div className="stack-sm">
          {LAB_TYPES.map((t) => <button key={t} className="option" onClick={() => setType(t)}><span className="option__icon">{t[0].toUpperCase()}</span><span><span className="t-heading">{LAB_LABEL[t]}</span><br /><span className="t-body t-muted">{t === "electronics" ? "Circuits, instruments" : t === "structural" ? "Trusses, beams" : "Gears, linkages"}</span></span></button>)}
        </div>
        <Link href="/" className="link center">Back</Link>
      </main>
    );
  }
  return (
    <>
      <LabShell demo onClose={() => setType(null)} />
      <div style={{ position: "fixed", left: 12, right: 12, top: 68, zIndex: 40, display: "flex", justifyContent: "center", pointerEvents: "none" }}>
        <Link href="/signup" className="btn btn--primary btn--sm" style={{ pointerEvents: "auto" }} onClick={() => saveDemoForSignup(useLab.getState().scene, type)}>Create an account to save</Link>
      </div>
    </>
  );
}
