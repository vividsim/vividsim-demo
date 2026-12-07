import Link from "next/link";
import { notFound } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { Icon } from "@/components/Icon";
import { Empty } from "@/components/ui";
import ReportButton from "@/components/app/ReportButton";
import SaveButton from "@/components/app/SaveButton";
import type { Course, Curriculum } from "@/lib/types";

export const dynamic = "force-dynamic";
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params; const sb = await createClient();
  const { data } = await sb.from("curriculums").select("title").eq("id", id).maybeSingle();
  return { title: data?.title ?? "Curriculum" };
}

export default async function CurriculumPage({ params }: { params: Promise<{ id: string }> }) {
  const p = await requireProfile();
  const { id } = await params;
  const sb = await createClient();
  const { data: c } = await sb.from("curriculums").select("*").eq("id", id).maybeSingle();
  if (!c) notFound();
  const cur = c as Curriculum;
  const [{ data: courses }, { data: sv }] = await Promise.all([
    sb.from("courses").select("*").eq("curriculum_id", id).order("outline_order"),
    sb.from("library_items").select("item_id").eq("user_id", p.id).eq("item_type", "curriculum").eq("item_id", id),
  ]);
  const mine = cur.owner === p.id;
  return (
    <main className="screen">
      <header className="page-head"><Link href="/library" className="icon-btn" aria-label="Back"><Icon name="chevronLeft" /></Link><h1 className="t-title grow">{cur.title}</h1></header>
      <div className="stack-lg">
        <div className="row wrap">
          {cur.status !== "published" && <span className="badge">{cur.status === "pending_review" ? "In review" : cur.status === "rejected" ? "Not approved" : cur.status}</span>}
          {[cur.department, cur.level ? `${cur.level} level` : null].filter(Boolean).map((x) => <span key={x} className="chip chip--outline">{x}</span>)}
          <span className="grow" />
          {!mine && <SaveButton type="curriculum" id={id} saved={!!sv?.length} />}
          {!mine && <ReportButton type="curriculum" id={id} />}
        </div>
        {cur.description && <p className="t-body">{cur.description}</p>}
        {(courses ?? []).length ? (
          <div className="list">{((courses ?? []) as Course[]).map((co) => <Link key={co.id} href={`/course/${co.id}`} className="list-item"><span className="grow"><span className="list-title">{co.code ? `${co.code} · ` : ""}{co.title}</span>{co.summary && <span className="list-sub" style={{ display: "block" }}>{co.summary}</span>}</span><Icon name="chevronRight" /></Link>)}</div>
        ) : <Empty icon="book" title="No courses in this curriculum" />}
      </div>
    </main>
  );
}
