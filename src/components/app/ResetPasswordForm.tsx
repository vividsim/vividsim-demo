"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { Field } from "@/components/ui";

export default function ResetPasswordForm() {
  const router = useRouter();
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (pw.length < 8) { setErr("Use at least 8 characters."); return; }
    if (pw !== pw2) { setErr("The two passwords don't match."); return; }
    setErr(null); setBusy(true);
    const { error } = await createClient().auth.updateUser({ password: pw });
    if (error) { setErr(error.message); setBusy(false); return; }
    router.push("/home"); router.refresh();
  }

  return (
    <main className="screen" style={{ maxWidth: 420, margin: "0 auto" }}>
      <form className="stack-lg" onSubmit={submit}>
        <h1 className="t-title">Set a new password</h1>
        <p className="t-body t-muted">Choose a new password for your account. If you reached this page without using the link in your email, request a new link from the login page.</p>
        <Field label="New password"><input className="input" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} required minLength={8} /></Field>
        <Field label="Confirm new password"><input className="input" type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} required minLength={8} /></Field>
        {err && <div className="notice notice--error" role="alert">{err}</div>}
        <button className="btn btn--primary btn--block" disabled={busy}>{busy ? "Saving…" : "Save password"}</button>
        <Link className="t-body" href="/login">Back to login</Link>
      </form>
    </main>
  );
}