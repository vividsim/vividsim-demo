"use client";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { Empty, Field } from "@/components/ui";
import type { Profile } from "@/lib/types";

type Inst = { id: string; name: string; kind: "school" | "faculty" | "department"; parent_id: string | null };
export const INTERESTS = ["Circuits", "Embedded systems", "Digital logic", "Structures", "Machines", "Thermodynamics", "Robotics", "Control", "Materials", "Power", "Signals", "Fluids", "Mechatronics", "Mechanical design"];

export default function OnboardingFlow({ profile, institutions }: { profile: Profile; institutions: Inst[] }) {
  const router = useRouter();
  const [step, setStep] = useState(1);
  const [school, setSchool] = useState(profile.school ?? "");
  const [faculty, setFaculty] = useState(profile.faculty ?? "");
  const [department, setDepartment] = useState(profile.department ?? "");
  const [level, setLevel] = useState<number | null>(profile.level);
  const [interests, setInterests] = useState<string[]>(profile.interests ?? []);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [match, setMatch] = useState<{ title: string; courses: string[] } | null>(null);

  const schools = institutions.filter((i) => i.kind === "school");
  const schoolRow = schools.find((s) => s.name === school);
  const faculties = useMemo(() => institutions.filter((i) => i.kind === "faculty" && (!schoolRow || i.parent_id === schoolRow.id)), [institutions, schoolRow]);
  const depts = useMemo(() => { const f = faculties.find((x) => x.name === faculty); return institutions.filter((i) => i.kind === "department" && (!f || i.parent_id === f.id)); }, [institutions, faculties, faculty]);

  async function save(done: boolean) {
    setBusy(true); setErr(null);
    const supabase = createClient();
    const { error } = await supabase.from("profiles").update({ school: school || null, faculty: faculty || null, department: department || null, level, interests, onboarded: done, institution_id: schoolRow?.id ?? null }).eq("id", profile.id);
    setBusy(false);
    if (error) { setErr("Couldn't save. Check your connection and try again."); return false; }
    return true;
  }
  async function loadMatch() {
    const supabase = createClient();
    let q = supabase.from("curriculums").select("id,title").eq("status", "published").limit(1);
    if (department) q = q.ilike("department", `%${department}%`);
    if (level) q = q.eq("level", level);
    const { data } = await q;
    const cur = data?.[0];
    if (!cur) return setMatch(null);
    const { data: cs } = await supabase.from("courses").select("title").eq("curriculum_id", cur.id).order("outline_order").limit(3);
    setMatch({ title: cur.title, courses: (cs ?? []).map((c) => c.title) });
  }
  async function next() {
    if (step === 1) { if (await save(false)) setStep(2); }
    else if (step === 2) { if (interests.length < 3) return setErr("Pick at least 3 areas, or skip."); if (await save(false)) { await loadMatch(); setStep(3); } }
    else { if (await save(true)) { router.replace("/home"); router.refresh(); } }
  }
  async function skip() { if (await save(true)) { router.replace("/home"); router.refresh(); } }

  return (
    <main className="auth" style={{ justifyContent: "flex-start", paddingTop: 32 }}>
      <div className="step-bar" aria-label={`Step ${step} of 3`}>{[1, 2, 3].map((i) => <span key={i} data-on={i <= step ? "1" : "0"} />)}</div>
      {step === 1 && (
        <div className="stack">
          <div><h1 className="t-display">Where do you study?</h1><p className="t-body t-muted">We use this to suggest the right curriculum.</p></div>
          <Field label="School">{schools.length ? <select className="select" value={school} onChange={(e) => { setSchool(e.target.value); setFaculty(""); setDepartment(""); }}><option value="">Select your school</option>{schools.map((s) => <option key={s.id}>{s.name}</option>)}<option value="Other">Other</option></select> : <input className="input" value={school} onChange={(e) => setSchool(e.target.value)} placeholder="Your university or school" />}</Field>
          <Field label="Faculty">{faculties.length && school !== "Other" ? <select className="select" value={faculty} onChange={(e) => { setFaculty(e.target.value); setDepartment(""); }}><option value="">Select</option>{faculties.map((s) => <option key={s.id}>{s.name}</option>)}</select> : <input className="input" value={faculty} onChange={(e) => setFaculty(e.target.value)} placeholder="e.g. Engineering" />}</Field>
          <Field label="Department">{depts.length && school !== "Other" ? <select className="select" value={department} onChange={(e) => setDepartment(e.target.value)}><option value="">Select</option>{depts.map((s) => <option key={s.id}>{s.name}</option>)}</select> : <input className="input" value={department} onChange={(e) => setDepartment(e.target.value)} placeholder="e.g. Electrical Engineering" />}</Field>
          <div className="field"><span className="label">Level</span><div className="chips">{[100, 200, 300, 400, 500].map((l) => <button key={l} className="chip" aria-pressed={level === l} onClick={() => setLevel(l)}>{l}</button>)}</div></div>
        </div>
      )}
      {step === 2 && (
        <div className="stack">
          <div><h1 className="t-display">What are you into?</h1><p className="t-body t-muted">Pick at least 3 areas. You can change these any time.</p></div>
          <div className="chips">{INTERESTS.map((i) => <button key={i} className="chip" aria-pressed={interests.includes(i)} onClick={() => setInterests((s) => (s.includes(i) ? s.filter((x) => x !== i) : [...s, i]))}>{i}</button>)}</div>
          <p className="hint">{interests.length} selected</p>
        </div>
      )}
      {step === 3 && (
        <div className="stack">
          <div><h1 className="t-display">Your start</h1><p className="t-body t-muted">We'll build your Home from your department's curriculum and your interests.</p></div>
          {match ? <div className="card"><div className="t-heading">{match.title}</div>{match.courses.length > 0 && <ul className="bullets" style={{ marginTop: 8 }}>{match.courses.map((c) => <li key={c}>{c}</li>)}</ul>}</div> : <Empty icon="library" title="No curriculum for your department yet" body="You can create your own in Library, or explore labs in the Lab tab." />}
        </div>
      )}
      {err && <p className="error-text" role="alert">{err}</p>}
      <div className="stack-sm" style={{ marginTop: "auto" }}>
        <button className="btn btn--primary btn--block" disabled={busy} onClick={next}>{busy ? <span className="spinner" /> : step === 3 ? "Go to Home" : step === 2 ? "Show my curriculum" : "Continue"}</button>
        <button className="btn btn--ghost btn--block" disabled={busy} onClick={step === 1 ? skip : () => (step === 2 ? setStep(3) : skip())}>{step === 1 ? "I'm not a student · Skip" : "Skip"}</button>
        {step > 1 && <button className="btn btn--ghost btn--block" onClick={() => setStep(step - 1)}>Back</button>}
      </div>
      <p className="center hint"><Link href="/legal/privacy" className="link">How we use this</Link></p>
    </main>
  );
}
