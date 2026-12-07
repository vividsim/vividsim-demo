"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import type { ReportRow } from "@/lib/types";

export default function ReportActions({ report }: { report: ReportRow }) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const router = useRouter();
  const removable = report.target_type === "component" || report.target_type === "curriculum";
  async function close(status: "actioned" | "dismissed") {
    setBusy(true); setErr(null);
    const sb = createClient();
    if (status === "actioned" && removable) {
      if (note.trim().length < 5) { setErr("Add a reason. The owner is told why."); setBusy(false); return; }
      const { error } = await sb.rpc("staff_remove_content", { ttype: report.target_type, tid: report.target_id, why: note.trim() });
      if (error) { setErr(error.message); setBusy(false); return; }
    }
    const { data: u } = await sb.auth.getUser();
    const { error } = await sb.from("reports").update({ status, resolution: note.trim() || null, handled_by: u.user?.id, handled_at: new Date().toISOString() }).eq("id", report.id);
    if (error) { setErr(error.message); setBusy(false); return; }
    router.refresh();
  }
  return (
    <div className="stack">
      <input className="input" placeholder={removable ? "Reason (sent to the owner if removed)" : "Resolution note"} value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} />
      {err && <div className="notice notice--error" role="alert">{err}</div>}
      <div className="row wrap">
        {removable && <button className="btn btn--primary btn--sm" disabled={busy} onClick={() => close("actioned")}>Remove content</button>}
        {!removable && <button className="btn btn--primary btn--sm" disabled={busy} onClick={() => close("actioned")}>Mark actioned</button>}
        <button className="btn btn--ghost btn--sm" disabled={busy} onClick={() => close("dismissed")}>Dismiss</button>
      </div>
    </div>
  );
}
