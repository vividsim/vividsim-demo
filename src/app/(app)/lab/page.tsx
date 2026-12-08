import Link from "next/link";
import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { requireProfile } from "@/lib/auth";
import { Empty, SectionHead } from "@/components/ui";
import { relTime } from "@/lib/time";
import { Icon } from "@/components/Icon";
import LabLaunch from "@/components/app/LabLaunch";
import { LAB_LABEL, MODE_LABEL } from "@/lib/types";
import type { LabMode, LabType } from "@/lab/types";

export const metadata: Metadata = { title: "Lab" };
export const dynamic = "force-dynamic";

export default async function LabHome() {
  await requireProfile();
  const supabase = await createClient();
  const [{ data: recent }, { data: topics }] = await Promise.all([
    supabase.from("scenes").select("id,title,lab_type,mode,updated_at").order("updated_at", { ascending: false }).limit(8),
    supabase.from("topics").select("id,title,suggested_lab_type,courses(title)").not("suggested_lab_type", "is", null).order("created_at", { ascending: false }).limit(6),
  ]);
  const scenes = (recent ?? []) as { id: string; title: string; lab_type: LabType; mode: LabMode; updated_at: string }[];
  const courseTopics = (topics ?? []) as unknown as { id: string; title: string; suggested_lab_type: LabType; courses: { title: string } | null }[];
  return (
    <main className="screen">
      <header className="page-head"><h1 className="t-title grow">Lab</h1></header>
      <div className="stack-lg">
        <section><SectionHead title="Start a new lab" /><LabLaunch /></section>
        <section>
          <SectionHead title="Your labs" />
          {scenes.length ? (
            <div className="list">
              {scenes.map((s) => (
                <Link key={s.id} href={`/lab/${s.id}`} className="list-item">
                  <span className="avatar"><Icon name="lab" /></span>
                  <span className="grow"><span className="list-title">{s.title}</span><span className="list-sub" style={{ display: "block" }}>{LAB_LABEL[s.lab_type]} · {MODE_LABEL[s.mode]} · {relTime(s.updated_at)}</span></span>
                  <Icon name="chevronRight" />
                </Link>
              ))}
            </div>
          ) : <Empty icon="lab" title="No labs yet" body="Labs you start appear here so you can pick up where you left off." />}
        </section>
        {courseTopics.length > 0 && (
          <section>
            <SectionHead title="Course labs" />
            <div className="list">
              {courseTopics.map((t) => (
                <Link key={t.id} href={`/topic/${t.id}`} className="list-item"><span className="grow"><span className="list-title">{t.title}</span><span className="list-sub" style={{ display: "block" }}>{t.courses?.title ?? ""} · {LAB_LABEL[t.suggested_lab_type]}</span></span><Icon name="chevronRight" /></Link>
              ))}
            </div>
          </section>
        )}
      </div>
    </main>
  );
}
