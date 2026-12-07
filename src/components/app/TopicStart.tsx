"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/Toast";
import { createScene } from "@/lib/labs";
import { MODE_LABEL } from "@/lib/types";
import type { LabMode, LabType } from "@/lab/types";

const DESC: Record<LabMode, string> = {
  guided: "Step by step. Each action is checked, and you earn XP.",
  goal: "Goals are shown and you choose how to reach them. Earn XP.",
  sandbox: "Free build with no goals. No XP.",
};

export default function TopicStart({ topicId, title, labType, defaultMode, locked, resumeId }: { topicId: string; title: string; labType: LabType; defaultMode: LabMode; locked: boolean; resumeId: string | null }) {
  const router = useRouter();
  const toast = useToast();
  const [mode, setMode] = useState<LabMode>(defaultMode);
  const [busy, setBusy] = useState(false);
  async function go() {
    if (resumeId) { router.push(`/lab/${resumeId}`); return; }
    setBusy(true);
    try { router.push(`/lab/${await createScene({ labType, mode, topicId, title })}`); }
    catch (e) { toast(e instanceof Error ? e.message : "Could not open the lab", true); setBusy(false); }
  }
  return (
    <div className="stack">
      {!resumeId && (
        <>
          <div className="t-heading">Choose how to work</div>
          {(["guided", "goal", "sandbox"] as LabMode[]).map((m) => {
            const off = locked && m !== defaultMode;
            return (
              <label key={m} className="card row" style={{ cursor: off ? "not-allowed" : "pointer", opacity: off ? 0.5 : 1 }}>
                <input type="radio" name="mode" checked={mode === m} disabled={off} onChange={() => setMode(m)} />
                <span className="grow"><span className="list-title">{MODE_LABEL[m]}</span><span className="list-sub" style={{ display: "block" }}>{DESC[m]}</span></span>
              </label>
            );
          })}
          {locked && <p className="t-caption t-muted">The author set this topic to {MODE_LABEL[defaultMode]} mode.</p>}
        </>
      )}
      <button className="btn btn--primary btn--block" disabled={busy} onClick={go}>{busy ? "Opening…" : resumeId ? "Continue lab" : "Enter lab"}</button>
    </div>
  );
}
