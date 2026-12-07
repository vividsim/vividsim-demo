"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { submitForReview } from "@/lib/components";
import { useToast } from "@/components/Toast";

export default function SubmitReview({ id, submitted }: { id: string; submitted: boolean }) {
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  const toast = useToast();
  if (submitted) return <div className="notice">Submitted for review. You'll get a notification with the decision.</div>;
  return <button className="btn btn--soft btn--block" disabled={busy} onClick={async () => { setBusy(true); try { await submitForReview(id); toast("Submitted for review"); router.refresh(); } catch (e) { toast(e instanceof Error ? e.message : "Could not submit", true); setBusy(false); } }}>{busy ? "Submitting…" : "Submit for review"}</button>;
}
