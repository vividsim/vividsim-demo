import type { Course, Curriculum, Topic } from "@/lib/types";
import Decision from "./Decision";

export default function ReviewCurriculum({ c, courses, topics }: { c: Curriculum; courses: Course[]; topics: Topic[] }) {
  return (
    <article className="card stack">
      <div className="row wrap"><div className="t-heading grow">{c.title}</div><span className="chip chip--outline">{c.visibility === "school" ? "School" : "Public"}</span>{c.department && <span className="chip chip--outline">{c.department}</span>}</div>
      {c.description && <p className="t-body">{c.description}</p>}
      <details><summary className="t-body">{courses.length} courses, {topics.length} topics</summary>
        <div className="stack" style={{ marginTop: 8 }}>{courses.map((co) => <div key={co.id}><div className="list-title">{co.code ? `${co.code} · ` : ""}{co.title}</div><ul style={{ margin: "4px 0 0", paddingLeft: 20 }}>{topics.filter((t) => t.course_id === co.id).map((t) => <li key={t.id} className="t-body">{t.title}</li>)}</ul></div>)}</div>
      </details>
      <Decision rpc="review_curriculum" id={c.id} approveLabel="Approve and publish" approveValue="verified" />
    </article>
  );
}
