"use client";
import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { BRAND } from "@/config/brand";
import { createClient } from "@/lib/supabase/client";
import { Field } from "@/components/ui";

const GoogleG = () => <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9 3.5l6.7-6.7C35.7 2.4 30.2 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.8 6C12.3 13.5 17.6 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.6 5.9c4.4-4.1 7-10.1 7-17.6z"/><path fill="#FBBC05" d="M10.4 28.8A14.5 14.5 0 0 1 9.5 24c0-1.7.3-3.3.9-4.8l-7.8-6A24 24 0 0 0 0 24c0 3.9.9 7.5 2.6 10.8l7.8-6z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.6-5.9c-2.1 1.4-4.9 2.3-8.3 2.3-6.4 0-11.7-4-13.6-9.5l-7.8 6C6.5 42.6 14.6 48 24 48z"/></svg>;

export default function AuthForm({ mode }: { mode: "login" | "signup" }) {
  const router = useRouter();
  const next = useSearchParams().get("next") || "/home";
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const signup = mode === "signup";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr(null); setInfo(null);
    if (signup && name.trim().length < 2) return setErr("Enter your full name.");
    if (!/^\S+@\S+\.\S+$/.test(email)) return setErr("Enter a valid email address.");
    if (password.length < 8) return setErr("Password must be at least 8 characters.");
    if (signup && !agree) return setErr("Please agree to the Terms and Privacy Policy to continue.");
    setBusy(true);
    const supabase = createClient();
    try {
      if (signup) {
        const { data, error } = await supabase.auth.signUp({ email, password, options: { data: { full_name: name.trim() }, emailRedirectTo: `${location.origin}/auth/callback?next=${encodeURIComponent(next)}` } });
        if (error) throw error;
        if (!data.session) { setInfo("Check your email to confirm your account, then log in."); return; }
        router.replace("/onboarding");
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        router.replace(next);
        router.refresh();
      }
    } catch (x) {
      const m = (x as Error).message;
      setErr(/invalid login/i.test(m) ? "That email and password don't match." : /already registered/i.test(m) ? "An account with that email already exists. Try logging in." : m);
    } finally { setBusy(false); }
  }

  async function google() {
    setErr(null);
    const { error } = await createClient().auth.signInWithOAuth({ provider: "google", options: { redirectTo: `${location.origin}/auth/callback?next=${encodeURIComponent(next)}` } });
    if (error) setErr(error.message);
  }
  async function forgot() {
    if (!/^\S+@\S+\.\S+$/.test(email)) return setErr("Enter your email above first.");
    const { error } = await createClient().auth.resetPasswordForEmail(email, { redirectTo: `${location.origin}/auth/callback?next=/reset-password` });
    if (error) setErr(error.message); else setInfo("If that email has an account, a reset link is on its way.");
  }

  return (
    <main className="auth">
      <div className="stack-sm">
        <Link href="/" className="t-eyebrow">{BRAND.name}</Link>
        <h1 className="t-display">{signup ? "Create your account" : "Welcome back"}</h1>
        <p className="t-body t-muted">{signup ? "Takes under a minute. You'll pick your department next." : "Log in to pick up where you left off."}</p>
      </div>
      <form className="stack" onSubmit={submit} noValidate>
        {signup && <Field label="Full name"><input className="input" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} /></Field>}
        <Field label="Email"><input className="input" type="email" autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
        <Field label="Password" hint={signup ? "At least 8 characters" : undefined}><input className="input" type="password" autoComplete={signup ? "new-password" : "current-password"} value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
        {signup && <label className="check"><input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} /><span>I agree to the <Link className="link" href={BRAND.legal.termsUrl}>Terms</Link> and the <Link className="link" href={BRAND.legal.privacyUrl}>Privacy Policy</Link>, including how my learning data is stored and used by the AI tutor.</span></label>}
        {err && <p className="error-text" role="alert">{err}</p>}
        {info && <p className="notice" role="status">{info}</p>}
        <button className="btn btn--primary btn--block" disabled={busy}>{busy ? <span className="spinner" /> : signup ? "Create account" : "Log in"}</button>
        {!signup && <button type="button" className="btn btn--ghost btn--block" onClick={forgot}>Forgot password?</button>}
      </form>
      <div className="divider">or</div>
      <button className="btn btn--google btn--block" onClick={google}><GoogleG /> Continue with Google</button>
      <p className="t-body t-muted center">{signup ? <>Already have an account? <Link className="link" href="/login">Log in</Link></> : <>New here? <Link className="link" href="/signup">Create an account</Link></>}</p>
      <p className="center"><Link className="link" href="/demo">Try a demo lab without an account</Link></p>
    </main>
  );
}
