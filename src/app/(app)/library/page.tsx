import Link from "next/link";
import type { Metadata } from "next";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { Empty, SectionHead, TrustBadge } from "@/components/ui";
import { Icon } from "@/components/Icon";
import { LAB_LABEL, type ComponentRow, type Curriculum } from "@/lib/types";

export const metadata: Metadata = { title: "Library" };
export const dynamic = "force-dynamic";

const STATUS: Record<string, string> = { draft: "Draft", pending_review: "In review", published: "Published", rejected: "Rejected", removed: "Removed" };

export default async function Library({ searchParams }: { searchParams: Promise<{ type?: string }> }) {
  const profile = await requireProfile();
  const { type } = await searchParams;
  const supabase = await createClient();
  const [cur, comps, saved] = await Promise.all([
    supabase.from("curriculums").select("*").eq("owner", profile.id).order("updated_at", { ascending: false }),
    supabase.from("components").select("id,name,lab_type,kind,status,visibility,submitted,spec").eq("owner", profile.id).order("updated_at", { ascending: false }),
    supabase.from("library_items").select("item_type,item_id").eq("user_id", profile.id).order("created_at", { ascending: false }),
  ]);
  const curriculums = (cur.data ?? []) as Curriculum[];
  const components = (comps.data ?? []) as Pick<ComponentRow, "id" | "name" | "lab_type" | "kind" | "status" | "submitted">[];
  const raw = (saved.data ?? []) as { item_type: "curriculum" | "course" | "component" | "scene"; item_id: string }[];
  const ids = (t: string) => raw.filter((r) => r.item_type === t).map((r) => r.item_id);
  const [sc, sco, scm] = await Promise.all([
    ids("curriculum").length ? supabase.from("curriculums").select("id,title").in("id", ids("curriculum")) : { data: [] },
    ids("course").length ? supabase.from("courses").select("id,title").in("id", ids("course")) : { data: [] },
    ids("component").length ? supabase.from("components").select("id,name").in("id", ids("component")) : { data: [] },
  ]);
  const items: { key: string; href: string; title: string }[] = [
    ...((sc.data ?? []) as { id: string; title: string }[]).map((r) => ({ key: r.id, href: `/curriculum/${r.id}`, title: r.title })),
    ...((sco.data ?? []) as { id: string; title: string }[]).map((r) => ({ key: r.id, href: `/course/${r.id}`, title: r.title })),
    ...((scm.data ?? []) as { id: string; name: string }[]).map((r) => ({ key: r.id, href: `/component/${r.id}`, title: r.name })),
  ];
  const filters = [["", "All"], ["curriculums", "Curriculums"], ["components", "Components"], ["saved", "Saved"]];
  const show = (k: string) => !type || type === k;

  return (
    <main className="screen">
      <header className="page-head">
        <h1 className="t-title grow">Library</h1>
        <Link href="/library/new" className="btn btn--primary btn--sm"><Icon name="plus" size={18} /> Create</Link>
      </header>
      <div className="chips" style={{ marginBottom: 16 }}>
        {filters.map(([v, l]) => <Link key={v} href={v ? `/library?type=${v}` : "/library"} className={`chip ${(type ?? "") === v ? "chip--on" : "chip--outline"}`}>{l}</Link>)}
      </div>
      <div className="stack-lg">
        {show("curriculums") && (
          <section>
            <SectionHead title="My curriculums" />
            {curriculums.length ? (
              <div className="list">
                {curriculums.map((c) => (
                  <Link key={c.id} href={`/curriculum/${c.id}`} className="list-item"><span className="grow"><span className="list-title">{c.title}</span><span className="list-sub" style={{ display: "block" }}>{STATUS[c.status]} · {c.visibility === "private" ? "Only me" : c.visibility === "school" ? "My school" : "Public"}</span></span><Icon name="chevronRight" /></Link>
                ))}
              </div>
            ) : <Empty icon="library" title="No curriculums yet" body="Upload a syllabus or paste an outline and we'll turn it into courses and topics." action={<Link className="btn btn--soft" href="/library/new">Create a curriculum</Link>} />}
          </section>
        )}
        {show("components") && (
          <section>
            <SectionHead title="My components" />
            {components.length ? (
              <div className="list">
                {components.map((c) => (
                  <Link key={c.id} href={`/component/${c.id}`} className="list-item"><span className="avatar"><Icon name="cube" /></span><span className="grow"><span className="list-title">{c.name}</span><span className="list-sub" style={{ display: "block" }}>{LAB_LABEL[c.lab_type]} · {c.kind === "instrument" ? "Instrument" : "Component"}{c.submitted ? " · Submitted" : ""}</span></span><TrustBadge status={c.status} /></Link>
                ))}
              </div>
            ) : <Empty icon="cube" title="No components yet" body="Generate a component from the parts panel inside any lab. It will appear here." />}
          </section>
        )}
        {show("saved") && (
          <section>
            <SectionHead title="Saved" />
            {items.length ? (
              <div className="list">{items.map((i) => <Link key={i.key} href={i.href} className="list-item"><span className="grow list-title">{i.title}</span><Icon name="chevronRight" /></Link>)}</div>
            ) : <Empty icon="bookmark" title="Nothing saved" body="Save courses and components to find them here." />}
          </section>
        )}
      </div>
    </main>
  );
}
