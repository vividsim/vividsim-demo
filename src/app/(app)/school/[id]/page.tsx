import Link from "next/link";
import { notFound } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { Icon } from "@/components/Icon";
import { Empty } from "@/components/ui";
import FollowButton from "@/components/app/FollowButton";
import type { Curriculum, Institution } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function School({ params }: { params: Promise<{ id: string }> }) {
  const p = await requireProfile();
  const { id } = await params;
  const sb = await createClient();
  const { data } = await sb.from("institutions").select("*").eq("id", id).maybeSingle();
  if (!data) notFound();
  const inst = data as Institution;
  const [{ data: cur }, { data: f }] = await Promise.all([
    sb.from("curriculums").select("*").eq("institution_id", id).eq("status", "published").order("title"),
    sb.from("follows").select("target_id").eq("user_id", p.id).eq("target_type", "institution").eq("target_id", id),
  ]);
  return (
    <main className="screen">
      <header className="page-head"><Link href="/home" className="icon-btn" aria-label="Back"><Icon name="chevronLeft" /></Link><h1 className="t-title grow">{inst.name}</h1><FollowButton type="institution" id={id} following={!!f?.length} /></header>
      <div className="stack-lg">
        {inst.verified && <span className="badge">Verified school</span>}
        {(cur ?? []).length ? <div className="list">{((cur ?? []) as Curriculum[]).map((c) => <Link key={c.id} href={`/curriculum/${c.id}`} className="list-item"><span className="grow"><span className="list-title">{c.title}</span><span className="list-sub" style={{ display: "block" }}>{[c.department, c.level ? `${c.level} level` : null].filter(Boolean).join(" · ")}</span></span><Icon name="chevronRight" /></Link>)}</div>
          : <Empty icon="library" title="No curriculums from this school yet" />}
      </div>
    </main>
  );
}
