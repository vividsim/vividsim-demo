"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Field } from "@/components/ui";
import { useToast } from "@/components/Toast";
import { createClient } from "@/lib/supabase/client";
import { BRAND } from "@/config/brand";
import type { Profile } from "@/lib/types";

type S = Profile["settings"];
const mail = (subject: string, email: string) => `mailto:${BRAND.supportEmail}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(`Account email: ${email}\n\nPlease handle this request for my account.`)}`;

export default function SettingsForm({ profile, email, schools }: { profile: Profile; email: string; schools: { id: string; name: string }[] }) {
  const router = useRouter();
  const toast = useToast();
  const [f, setF] = useState({ name: profile.name, faculty: profile.faculty ?? "", department: profile.department ?? "", level: profile.level ? String(profile.level) : "", institution_id: profile.institution_id ?? "" });
  const [s, setS] = useState<S>({ ...profile.settings });
  const [busy, setBusy] = useState(false);

  async function save() {
    if (!f.name.trim()) { toast("Name can't be empty", true); return; }
    setBusy(true);
    const inst = schools.find((x) => x.id === f.institution_id);
    const { error } = await createClient().from("profiles").update({
      name: f.name.trim(), faculty: f.faculty.trim() || null, department: f.department.trim() || null,
      level: f.level ? Number(f.level) : null, institution_id: f.institution_id || null, school: inst?.name ?? profile.school, settings: s,
    }).eq("id", profile.id);
    setBusy(false);
    if (error) { toast("Could not save. Try again.", true); return; }
    toast("Saved"); router.refresh();
  }
  async function signOut() { await createClient().auth.signOut(); router.push("/"); router.refresh(); }
  const tog = (k: keyof S, label: string, hint: string) => (
    <label className="row" style={{ cursor: "pointer", padding: "8px 0" }}>
      <span className="grow"><span className="list-title">{label}</span><span className="list-sub" style={{ display: "block" }}>{hint}</span></span>
      <input type="checkbox" role="switch" checked={!!s[k]} onChange={(e) => setS({ ...s, [k]: e.target.checked })} style={{ width: 22, height: 22 }} />
    </label>
  );

  return (
    <div className="stack-lg">
      <section className="stack">
        <div className="t-heading">Account</div>
        <Field label="Email"><input className="input" value={email} readOnly /></Field>
        <Field label="Name"><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="School"><select className="input" value={f.institution_id} onChange={(e) => setF({ ...f, institution_id: e.target.value })}><option value="">{schools.length ? "Not set" : "No schools available yet"}</option>{schools.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>
        <Field label="Faculty"><input className="input" value={f.faculty} onChange={(e) => setF({ ...f, faculty: e.target.value })} /></Field>
        <Field label="Department"><input className="input" value={f.department} onChange={(e) => setF({ ...f, department: e.target.value })} /></Field>
        <Field label="Level"><select className="input" value={f.level} onChange={(e) => setF({ ...f, level: e.target.value })}><option value="">Not set</option>{[100, 200, 300, 400, 500].map((l) => <option key={l} value={l}>{l}</option>)}</select></Field>
      </section>
      <section>
        <div className="t-heading">Lab</div>
        {tog("insights", "Live insights", "Short explanations when something in your circuit or structure needs attention.")}
        {tog("reduceMotion", "Reduce motion", "Calmer animations and no camera easing.")}
        {tog("dataSaver", "Data saver", "Lower graphics quality and fewer background syncs.")}
      </section>
      <button className="btn btn--primary btn--block" disabled={busy} onClick={save}>{busy ? "Saving…" : "Save changes"}</button>
      <section className="stack">
        <div className="t-heading">Your data</div>
        <p className="t-body t-muted">You can ask for a copy of your data or for your account to be deleted. We will confirm by email.</p>
        <a className="btn btn--soft btn--block" href={mail("Data export request", email)}>Request my data</a>
        <a className="btn btn--soft btn--block" href={mail("Account deletion request", email)}>Request account deletion</a>
        <div className="row wrap"><Link className="t-body" href="/legal/privacy">Privacy</Link><Link className="t-body" href="/legal/terms">Terms</Link></div>
      </section>
      <button className="btn btn--ghost btn--block" onClick={signOut}>Sign out</button>
    </div>
  );
}
