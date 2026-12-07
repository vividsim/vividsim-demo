import Link from "next/link";
import { notFound } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { Icon } from "@/components/Icon";
import { Empty, Progress } from "@/components/ui";
import SaveButton from "@/components/app/SaveButton";
import { LAB_LABEL, type Course, type Topic } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function CoursePage({ params }: { params: Promise<{ id: string }> }) {
  const p = await requireProfile();
  const { id } = await params;
  const sb = await createClient();
  const { data: c } = await sb.from("courses").select("*").eq("id", id).maybeSingle();
  if (!c) notFound();
  const course = c as Course;
  const { data: t } = await sb.from("topics").select("*").eq("course_id", id).order("outline_order");
  const topics = (t ?? []) as Topic[];
  const [{ data: pr }, { data: sv }] = await Promise.all([
    topics.length ? sb.from("progress").select("topic_id,percent,completed_at").eq("user_id", p.id).in("topic_id", topics.map((x) => x.id)) : Promise.resolve({ data: [] }),
    sb.from("library_items").select("item_id").eq("user_id", p.id).eq("item_type", "course").eq("item_id", id),
  ]);
  const prog = new Map(((pr ?? []) as { topic_id: string; percent: number; completed_at: string | null }[]).map((r) => [r.topic_id, r]));
  const doneCount = topics.filter((x) => prog.get(x.id)?.completed_at).length;
  return (
    <main className="screen">
      <header className="page-head"><Link href={`/curriculum/${course.curriculum_id}`} className="icon-btn" aria-label="Back"><Icon name="chevronLeft" /></Link><h1 className="t-title grow">{course.title}</h1><SaveButton type="course" id={id} saved={!!sv?.length} /></header>
      <div className="stack-lg">
        {course.summary && <p className="t-body">{course.summary}</p>}
        {topics.length > 0 && <div><div className="t-caption t-muted" style={{ marginBottom: 6 }}>{doneCount} of {topics.length} topics done</div><Progress value={Math.round((doneCount / topics.length) * 100)} /></div>}
        {topics.length ? (
          <div className="list">
            {topics.map((tp) => {
              const r = prog.get(tp.id);
              return <Link key={tp.id} href={`/topic/${tp.id}`} className="list-item"><span className="grow"><span className="list-title">{tp.title}</span><span className="list-sub" style={{ display: "block" }}>{[tp.suggested_lab_type ? LAB_LABEL[tp.suggested_lab_type] : "Reading only", tp.est_minutes ? `${tp.est_minutes} min` : null].filter(Boolean).join(" · ")}</span></span>{r?.completed_at ? <span className="badge">Done</span> : r ? <span className="t-caption t-muted">{r.percent}%</span> : null}<Icon name="chevronRight" /></Link>;
            })}
          </div>
        ) : <Empty icon="book" title="No topics yet" />}
      </div>
    </main>
  );
}
