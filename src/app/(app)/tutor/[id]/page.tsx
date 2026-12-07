import Link from "next/link";
import { notFound } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { Icon } from "@/components/Icon";
import { Empty } from "@/components/ui";
import FollowButton from "@/components/app/FollowButton";
import type { Curriculum } from "@/lib/types";

export const dynamic = "force-dynamic";

/** A creator's public page: only the public_profiles fields (name, school, department) plus their published work. */
export default async function Tutor({ params }: { params: Promise<{ id: string }> }) {
  const p = await requireProfile();
  const { id } = await params;
  const sb = await createClient();
  const { data } = await sb.from("public_profiles").select("*").eq("id", id).maybeSingle();
  if (!data) notFound();
  const [{ data: cur }, { data: f }] = await Promise.all([
    sb.from("curriculums").select("*").eq("owner", id).eq("status", "published").eq("visibility", "public"),
    sb.from("follows").select("target_id").eq("user_id", p.id).eq("target_type", "user").eq("target_id", id),
  ]);
  return (
    <main className="screen">
      <header className="page-head"><Link href="/home" className="icon-btn" aria-label="Back"><Icon name="chevronLeft" /></Link><h1 className="t-title grow">{data.name}</h1>{id !== p.id && <FollowButton type="user" id={id} following={!!f?.length} />}</header>
      <div className="stack-lg">
        <div className="t-body t-muted">{[data.school, data.department].filter(Boolean).join(" · ")}</div>
        {(cur ?? []).length ? <div className="list">{((cur ?? []) as Curriculum[]).map((c) => <Link key={c.id} href={`/curriculum/${c.id}`} className="list-item"><span className="grow list-title">{c.title}</span><Icon name="chevronRight" /></Link>)}</div> : <Empty icon="book" title="Nothing published yet" />}
      </div>
    </main>
  );
}
