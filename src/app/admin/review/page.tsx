import type { Metadata } from "next";
import { requireReviewer } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { Empty } from "@/components/ui";
import ReviewComponent from "@/components/admin/ReviewComponent";
import ReviewCurriculum from "@/components/admin/ReviewCurriculum";
import type { ComponentRow, Course, Curriculum, Topic } from "@/lib/types";

export const metadata: Metadata = { title: "Review queue" };
export const dynamic = "force-dynamic";

export default async function Review() {
  await requireReviewer();
  const sb = await createClient();
  const [{ data: comps }, { data: curs }] = await Promise.all([
    sb.from("components").select("*").eq("submitted", true).order("updated_at"),
    sb.from("curriculums").select("*").eq("status", "pending_review").order("updated_at"),
  ]);
  const curriculums = (curs ?? []) as Curriculum[];
  const outlines = await Promise.all(curriculums.map(async (c) => {
    const { data: courses } = await sb.from("courses").select("*").eq("curriculum_id", c.id).order("outline_order");
    const list = (courses ?? []) as Course[];
    const { data: topics } = list.length ? await sb.from("topics").select("*").in("course_id", list.map((x) => x.id)).order("outline_order") : { data: [] };
    return { c, courses: list, topics: (topics ?? []) as Topic[] };
  }));
  const components = (comps ?? []) as ComponentRow[];
  return (
    <div className="stack-lg">
      <h1 className="t-title">Review queue</h1>
      <section className="stack">
        <h2 className="t-heading">Components ({components.length})</h2>
        {components.length ? components.map((c) => <ReviewComponent key={c.id} item={c} />) : <Empty icon="check" title="Nothing waiting" body="Components submitted for verification appear here." />}
      </section>
      <section className="stack">
        <h2 className="t-heading">Curriculums ({outlines.length})</h2>
        {outlines.length ? outlines.map((o) => <ReviewCurriculum key={o.c.id} {...o} />) : <Empty icon="check" title="Nothing waiting" body="Curriculums shared with a school or the public appear here." />}
      </section>
    </div>
  );
}
