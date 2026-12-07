"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/Icon";
import { Field } from "@/components/ui";
import { useToast } from "@/components/Toast";
import { createClient } from "@/lib/supabase/client";
import { parseCurriculum, uploadFile, type ParsedOutline } from "@/lib/aiClient";
import { LAB_LABEL } from "@/lib/types";
import type { LabType } from "@/lab/types";

type Vis = "private" | "school" | "public";
const LABS: (LabType | "")[] = ["", "electronics", "structural", "mechanical"];
const blank = (): ParsedOutline => ({ title: "", courses: [] });

export default function NewCurriculum({ hasSchool, department, level, institutionId }: { hasSchool: boolean; department: string | null; level: number | null; institutionId: string | null }) {
  const router = useRouter();
  const toast = useToast();
  const [stage, setStage] = useState<"source" | "review">("source");
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [o, setO] = useState<ParsedOutline>(blank());
  const [vis, setVis] = useState<Vis>("private");
  const [attest, setAttest] = useState(false);

  async function parse() {
    setErr(null); setBusy(true);
    try {
      const body = file ? { assetId: (await uploadFile(file)).assetId } : { text };
      const r = await parseCurriculum(body);
      setO(r); setStage("review");
    } catch (e) { setErr(e instanceof Error ? e.message : "Could not read that. You can build the outline by hand."); }
    finally { setBusy(false); }
  }

  const upCourse = (i: number, v: Partial<ParsedOutline["courses"][number]>) => setO((s) => ({ ...s, courses: s.courses.map((c, k) => k === i ? { ...c, ...v } : c) }));
  const upTopic = (i: number, j: number, v: Partial<ParsedOutline["courses"][number]["topics"][number]>) => setO((s) => ({ ...s, courses: s.courses.map((c, k) => k === i ? { ...c, topics: c.topics.map((t, m) => m === j ? { ...t, ...v } : t) } : c) }));
  const move = <T,>(a: T[], i: number, d: number) => { const b = [...a]; const j = i + d; if (j < 0 || j >= b.length) return b; [b[i], b[j]] = [b[j], b[i]]; return b; };

  async function save() {
    if (!o.title.trim()) { setErr("Give the curriculum a title."); return; }
    if (vis !== "private" && !attest) { setErr("Confirm you have the right to share this content."); return; }
    setErr(null); setBusy(true);
    try {
      const sb = createClient();
      const { data: u } = await sb.auth.getUser();
      if (!u.user) throw new Error("Not signed in");
      const { data: cur, error } = await sb.from("curriculums").insert({
        owner: u.user.id, title: o.title.trim(), kind: vis === "school" ? "official" : vis === "public" ? "community" : "personal",
        visibility: vis, status: vis === "private" ? "published" : "pending_review", department, level, institution_id: vis === "school" ? institutionId : null,
      }).select("id").single();
      if (error) throw error;
      for (let i = 0; i < o.courses.length; i++) {
        const c = o.courses[i];
        const { data: course, error: ce } = await sb.from("courses").insert({ curriculum_id: cur.id, title: c.title.trim() || `Course ${i + 1}`, code: c.code || null, summary: c.summary || null, outline_order: i }).select("id").single();
        if (ce) throw ce;
        if (c.topics.length) {
          const { error: te } = await sb.from("topics").insert(c.topics.map((t, j) => ({
            course_id: course.id, title: t.title.trim() || `Topic ${j + 1}`, summary: t.summary || null, learning_goals: t.learningGoals ?? [],
            suggested_lab_type: t.suggestedLabType, est_minutes: t.estMinutes ?? null, outline_order: j,
          })));
          if (te) throw te;
        }
      }
      toast(vis === "private" ? "Curriculum saved" : "Submitted for review");
      router.push(`/curriculum/${cur.id}`);
    } catch (e) { setErr(e instanceof Error ? e.message : "Could not save. Try again."); setBusy(false); }
  }

  if (stage === "source") return (
    <div className="stack-lg">
      <header className="page-head"><h1 className="t-title grow">Create a curriculum</h1></header>
      <p className="t-body t-muted">Upload a syllabus (PDF or Word) or paste an outline. You can edit everything before saving.</p>
      <label className="card center" style={{ cursor: "pointer", borderStyle: "dashed" }}>
        <Icon name="upload" /><div className="list-title">{file ? file.name : "Choose a PDF or DOCX"}</div>
        <input type="file" accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" hidden onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
      </label>
      <Field label="Or paste an outline"><textarea className="input" rows={8} value={text} onChange={(e) => setText(e.target.value)} placeholder="Course titles, topics, learning goals…" disabled={!!file} /></Field>
      {err && <div className="notice notice--error" role="alert">{err}</div>}
      <div className="stack">
        <button className="btn btn--primary btn--block" disabled={busy || (!file && text.trim().length < 20)} onClick={parse}>{busy ? "Reading…" : "Read and organise"}</button>
        <button className="btn btn--ghost btn--block" onClick={() => { setO({ title: "", courses: [{ title: "", topics: [] }] }); setStage("review"); }}>Build it by hand</button>
      </div>
    </div>
  );

  return (
    <div className="stack-lg">
      <header className="page-head"><button className="icon-btn" onClick={() => setStage("source")} aria-label="Back"><Icon name="chevronLeft" /></button><h1 className="t-title grow">Review</h1></header>
      <Field label="Curriculum title"><input className="input" value={o.title} onChange={(e) => setO({ ...o, title: e.target.value })} /></Field>
      {o.courses.map((c, i) => (
        <section key={i} className="card stack">
          <div className="row">
            <input className="input grow" aria-label="Course title" placeholder="Course title" value={c.title} onChange={(e) => upCourse(i, { title: e.target.value })} />
            <input className="input" style={{ width: 96 }} aria-label="Course code" placeholder="Code" value={c.code ?? ""} onChange={(e) => upCourse(i, { code: e.target.value })} />
          </div>
          <div className="row">
            <button className="btn btn--ghost btn--sm" onClick={() => setO({ ...o, courses: move(o.courses, i, -1) })} disabled={i === 0}>Up</button>
            <button className="btn btn--ghost btn--sm" onClick={() => setO({ ...o, courses: move(o.courses, i, 1) })} disabled={i === o.courses.length - 1}>Down</button>
            <button className="btn btn--ghost btn--sm" onClick={() => setO({ ...o, courses: o.courses.filter((_, k) => k !== i) })}>Remove course</button>
          </div>
          {c.topics.map((t, j) => (
            <div key={j} className="stack" style={{ paddingLeft: 12, borderLeft: "2px solid var(--line)" }}>
              <input className="input" aria-label="Topic title" placeholder="Topic title" value={t.title} onChange={(e) => upTopic(i, j, { title: e.target.value })} />
              <textarea className="input" rows={2} aria-label="Learning goals, one per line" placeholder="Learning goals, one per line" value={(t.learningGoals ?? []).join("\n")} onChange={(e) => upTopic(i, j, { learningGoals: e.target.value.split("\n") })} />
              <div className="row wrap">
                <select className="input" style={{ width: "auto" }} aria-label="Lab type" value={t.suggestedLabType ?? ""} onChange={(e) => upTopic(i, j, { suggestedLabType: (e.target.value || null) as LabType | null })}>
                  {LABS.map((l) => <option key={l} value={l}>{l ? LAB_LABEL[l] : "No lab"}</option>)}
                </select>
                <button className="btn btn--ghost btn--sm" disabled={j === 0} onClick={() => upCourse(i, { topics: move(c.topics, j, -1) })}>Up</button>
                <button className="btn btn--ghost btn--sm" disabled={j === c.topics.length - 1} onClick={() => upCourse(i, { topics: move(c.topics, j, 1) })}>Down</button>
                <button className="btn btn--ghost btn--sm" onClick={() => upCourse(i, { topics: c.topics.filter((_, k) => k !== j) })}>Remove</button>
              </div>
            </div>
          ))}
          <button className="btn btn--soft btn--sm" onClick={() => upCourse(i, { topics: [...c.topics, { title: "", learningGoals: [], suggestedLabType: null }] })}><Icon name="plus" size={16} /> Add topic</button>
        </section>
      ))}
      <button className="btn btn--soft" onClick={() => setO({ ...o, courses: [...o.courses, { title: "", topics: [] }] })}><Icon name="plus" size={16} /> Add course</button>

      <section className="stack">
        <div className="t-heading">Who can see it</div>
        {([["private", "Only me", "Ready immediately."], ["school", "My school", hasSchool ? "Reviewed by platform staff before it appears." : "Add your school in Settings to use this."], ["public", "Everyone", "Reviewed by platform staff before it appears."]] as [Vis, string, string][]).map(([v, l, d]) => (
          <label key={v} className="card row" style={{ cursor: "pointer", opacity: v === "school" && !hasSchool ? 0.5 : 1 }}>
            <input type="radio" name="vis" checked={vis === v} disabled={v === "school" && !hasSchool} onChange={() => setVis(v)} />
            <span className="grow"><span className="list-title">{l}</span><span className="list-sub" style={{ display: "block" }}>{d}</span></span>
          </label>
        ))}
        {vis !== "private" && <label className="row"><input type="checkbox" checked={attest} onChange={(e) => setAttest(e.target.checked)} /><span className="t-body">I have the right to share this content and it follows the terms.</span></label>}
      </section>
      {err && <div className="notice notice--error" role="alert">{err}</div>}
      <button className="btn btn--primary btn--block" disabled={busy} onClick={save}>{busy ? "Saving…" : vis === "private" ? "Save curriculum" : "Submit for review"}</button>
    </div>
  );
}
