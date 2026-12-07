"use client";
import { useState } from "react";
import { Sheet, Field } from "@/components/ui";
import { useToast } from "@/components/Toast";
import { reportItem } from "@/lib/components";

const REASONS = ["Inaccurate or misleading", "Inappropriate content", "Copyright concern", "Spam", "Other"];
export default function ReportButton({ type, id }: { type: "component" | "curriculum" | "scene" | "user"; id: string }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState(REASONS[0]);
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  async function send() {
    setBusy(true);
    try { await reportItem({ type, id }, reason, details.trim() || undefined); toast("Report sent. Thank you."); setOpen(false); setDetails(""); }
    catch (e) { toast(e instanceof Error ? e.message : "Could not send", true); }
    finally { setBusy(false); }
  }
  return (
    <>
      <button className="btn btn--ghost btn--sm" onClick={() => setOpen(true)}>Report</button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Report this">
        <div className="stack">
          <Field label="Reason"><select className="input" value={reason} onChange={(e) => setReason(e.target.value)}>{REASONS.map((r) => <option key={r}>{r}</option>)}</select></Field>
          <Field label="Details (optional)"><textarea className="input" rows={3} value={details} onChange={(e) => setDetails(e.target.value)} maxLength={1000} /></Field>
          <button className="btn btn--primary btn--block" disabled={busy} onClick={send}>{busy ? "Sending…" : "Send report"}</button>
        </div>
      </Sheet>
    </>
  );
}
