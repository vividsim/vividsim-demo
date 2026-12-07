"use client";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

export default function PromoteButton() {
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div className="row">
      <button className="btn btn--soft" disabled={busy} onClick={async () => { setBusy(true); const { data, error } = await createClient().rpc("promote_community_components", { min_uses: 5 }); setBusy(false); setMsg(error ? error.message : `${data ?? 0} promoted`); }}>Run promotion</button>
      {msg && <span className="t-body t-muted" role="status">{msg}</span>}
    </div>
  );
}
