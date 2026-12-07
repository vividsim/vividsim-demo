import Link from "next/link";
import { notFound } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { Icon } from "@/components/Icon";
import { Empty } from "@/components/ui";
import FollowButton from "@/components/app/FollowButton";
import type { Curriculum } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function Community({ params }: { params: Promise<{ id: string }> }) {
  const p = await requireProfile();
  const { id } = await params;
  const sb = await createClient();
  const { data } = await sb.from("communities").select("*").eq("id", id).maybeSingle();
  if (!data) notFound();
  const [{ data: f }, { count }] = await Promise.all([
    sb.from("follows").select("target_id").eq("user_id", p.id).eq("target_type", "community").eq("target_id", id),
    sb.from("follows").select("user_id", { count: "exact", head: true }).eq("target_type", "community").eq("target_id", id),
  ]);
  let cur: Curriculum[] = [];
  if (data.topic) {
    const { data: c } = await sb.from("curriculums").select("*").eq("status", "published").eq("visibility", "public").ilike("title", `%${String(data.topic).replace(/[%_]/g, "")}%`).limit(20);
    cur = (c ?? []) as Curriculum[];
  }
  return (
    <main className="screen">
      <header className="page-head"><Link href="/home" className="icon-btn" aria-label="Back"><Icon name="chevronLeft" /></Link><h1 className="t-title grow">{data.name}</h1><FollowButton type="community" id={id} following={!!f?.length} /></header>
      <div className="stack-lg">
        <div className="t-body t-muted">{count ?? 0} member{count === 1 ? "" : "s"}{data.topic ? ` · ${data.topic}` : ""}</div>
        {cur.length ? <div className="list">{cur.map((c) => <Link key={c.id} href={`/curriculum/${c.id}`} className="list-item"><span className="grow list-title">{c.title}</span><Icon name="chevronRight" /></Link>)}</div> : <Empty icon="users" title="Nothing here yet" body="Curriculums that match this community's topic will appear here." />}
      </div>
    </main>
  );
}
