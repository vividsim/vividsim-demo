import Link from "next/link";
import type { Metadata } from "next";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { Icon } from "@/components/Icon";
import { Empty } from "@/components/ui";
import { CommunityRow, ComponentSpotlight, ContinueCard, CurriculumRow, InstitutionRow } from "@/components/app/home/Modules";
import type { Curriculum, ComponentRow } from "@/lib/types";

export const metadata: Metadata = { title: "Home" };
export const dynamic = "force-dynamic";

/** Home is a stack of independent modules. A module with no data renders nothing. */
export default async function Home() {
  const profile = await requireProfile();
  const supabase = await createClient();
  const first = profile.name.split(" ")[0] || "there";

  const [lastScene, unread, mine, newest, schools, comms, spotlight] = await Promise.all([
    supabase.from("scenes").select("id,title,lab_type,topic_id").not("topic_id", "is", null).order("updated_at", { ascending: false }).limit(1),
    supabase.from("notifications").select("id", { count: "exact", head: true }).eq("read", false),
    profile.department ? supabase.from("curriculums").select("*").eq("status", "published").ilike("department", `%${profile.department}%`).order("updated_at", { ascending: false }).limit(10) : Promise.resolve({ data: [] as Curriculum[] }),
    supabase.from("curriculums").select("*").eq("status", "published").eq("visibility", "public").order("created_at", { ascending: false }).limit(10),
    supabase.from("institutions").select("id,name").eq("kind", "school").order("name").limit(12),
    supabase.from("communities").select("id,name,topic").limit(10),
    supabase.from("components").select("id,name,spec,status").eq("status", "verified").limit(20),
  ]);

  let cont: { scene: { id: string; title: string; lab_type: "electronics" | "structural" | "mechanical" }; topic: string; course: string; progress: number } | null = null;
  const sc = lastScene.data?.[0];
  if (sc?.topic_id) {
    const [{ data: t }, { data: pr }] = await Promise.all([supabase.from("topics").select("title,course_id").eq("id", sc.topic_id).maybeSingle(), supabase.from("progress").select("percent,completed_at").eq("topic_id", sc.topic_id).maybeSingle()]);
    if (t && !pr?.completed_at) {
      const { data: c } = await supabase.from("courses").select("title").eq("id", t.course_id).maybeSingle();
      cont = { scene: sc, topic: t.title, course: c?.title ?? "", progress: pr?.percent ?? 0 };
    }
  }

  const dept = (mine.data ?? []) as Curriculum[];
  const recent = ((newest.data ?? []) as Curriculum[]).filter((c) => !dept.some((d) => d.id === c.id));
  const interests = profile.interests.map((i) => i.toLowerCase());
  const liked = recent.filter((c) => interests.some((i) => `${c.title} ${c.description ?? ""}`.toLowerCase().includes(i)));
  const comps = (spotlight.data ?? []) as Pick<ComponentRow, "id" | "name" | "spec" | "status">[];
  const spot = comps.length ? comps[Math.floor(new Date().getDate()) % comps.length] : null;
  const nothing = !cont && !dept.length && !recent.length && !(schools.data ?? []).length && !(comms.data ?? []).length && !spot;

  return (
    <main className="screen">
      <header className="page-head">
        <Link href="/profile" className="avatar" aria-label="Profile">{first.slice(0, 1).toUpperCase()}</Link>
        <h1 className="t-title grow">Hi, {first}</h1>
        <Link href="/search" className="icon-btn" aria-label="Search"><Icon name="search" /></Link>
        <Link href="/notifications" className="icon-btn" aria-label={`Notifications${unread.count ? `, ${unread.count} unread` : ""}`} style={{ position: "relative" }}><Icon name="bell" />{!!unread.count && <span className="dot" style={{ position: "absolute", top: 8, right: 8, background: "var(--accent)", border: "2px solid var(--fill)", width: 10, height: 10 }} />}</Link>
      </header>
      <div className="stack-lg">
        {cont && <ContinueCard {...cont} />}
        <CurriculumRow title={profile.department ? `${profile.department} curriculum` : "Your curriculum"} items={dept} href="/search" />
        <CurriculumRow title="Courses you might like" items={liked.length ? liked : recent.slice(0, 6)} href="/search" />
        {liked.length > 0 && <CurriculumRow title="New curriculums" items={recent.filter((c) => !liked.includes(c))} />}
        <InstitutionRow title="Top schools" items={schools.data ?? []} />
        {spot && <ComponentSpotlight id={spot.id} name={spot.name} summary={spot.spec.info.summary} />}
        <CommunityRow items={comms.data ?? []} />
        {nothing && (
          <Empty icon="lab" title="Your Home is ready" body="There are no curriculums on the platform yet. Start a sandbox lab, or create your own curriculum in Library." action={<div className="row wrap" style={{ justifyContent: "center" }}><Link className="btn btn--primary" href="/lab">Open Lab</Link><Link className="btn btn--soft" href="/library/new">Create a curriculum</Link></div>} />
        )}
      </div>
    </main>
  );
}
