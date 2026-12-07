import Link from "next/link";
import { notFound } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { Icon } from "@/components/Icon";
import TopicStart from "@/components/app/TopicStart";
import { LAB_LABEL, type Topic } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function TopicPage({ params }: { params: Promise<{ id: string }> }) {
  const p = await requireProfile();
  const { id } = await params;
  const sb = await createClient();
  const { data } = await sb.from("topics").select("*").eq("id", id).maybeSingle();
  if (!data) notFound();
  const t = data as Topic;
  const [{ data: scene }, { data: prog }] = await Promise.all([
    sb.from("scenes").select("id").eq("user_id", p.id).eq("topic_id", id).order("updated_at", { ascending: false }).limit(1),
    sb.from("progress").select("percent,completed_at").eq("user_id", p.id).eq("topic_id", id).maybeSingle(),
  ]);
  return (
    <main className="screen">
      <header className="page-head"><Link href={`/course/${t.course_id}`} className="icon-btn" aria-label="Back"><Icon name="chevronLeft" /></Link><h1 className="t-title grow">{t.title}</h1></header>
      <div className="stack-lg">
        <div className="row wrap">
          {t.suggested_lab_type && <span className="chip chip--outline">{LAB_LABEL[t.suggested_lab_type]} lab</span>}
          {t.est_minutes && <span className="chip chip--outline">{t.est_minutes} min</span>}
          {prog?.completed_at && <span className="badge">Done</span>}
        </div>
        {t.summary && <p className="t-body">{t.summary}</p>}
        {t.learning_goals.filter(Boolean).length > 0 && (
          <section><div className="t-heading" style={{ marginBottom: 8 }}>What you'll learn</div><ul className="stack" style={{ paddingLeft: 20, margin: 0 }}>{t.learning_goals.filter(Boolean).map((g, i) => <li key={i} className="t-body">{g}</li>)}</ul></section>
        )}
        {t.suggested_lab_type
          ? <TopicStart topicId={id} title={t.title} labType={t.suggested_lab_type} defaultMode={t.default_mode} locked={t.mode_locked} resumeId={scene?.[0]?.id ?? null} />
          : <div className="notice">This topic has no lab attached.</div>}
      </div>
    </main>
  );
}
