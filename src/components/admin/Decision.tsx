"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

/** Shared decision bar: Verify/Approve, Request changes, Reject, with a note sent to the owner. */
export default function Decision({ rpc, id, approveLabel, approveValue }: { rpc: "review_component" | "review_curriculum"; id: string; approveLabel: string; approveValue: string }) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const router = useRouter();
  async function decide(decision: string) {
    if (decision !== approveValue && note.trim().length < 5) { setErr("Add a short note so the author knows what to change."); return; }
    setErr(null); setBusy(true);
    const { error } = await createClient().rpc(rpc, { cid: id, decision, note: note.trim() || null });
    if (error) { setErr(error.message); setBusy(false); return; }
    router.refresh();
  }
  return (
    <div className="stack">
      <textarea className="input" rows={2} placeholder="Note to the author (required unless approving)" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} aria-label="Note to the author" />
      {err && <div className="notice notice--error" role="alert">{err}</div>}
      <div className="row wrap">
        <button className="btn btn--primary btn--sm" disabled={busy} onClick={() => decide(approveValue)}>{approveLabel}</button>
        <button className="btn btn--soft btn--sm" disabled={busy} onClick={() => decide("changes_requested")}>Request changes</button>
        <button className="btn btn--ghost btn--sm" disabled={busy} onClick={() => decide("rejected")}>Reject</button>
      </div>
    </div>
  );
}
