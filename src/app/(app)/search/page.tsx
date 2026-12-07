import Link from "next/link";
import type { Metadata } from "next";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { Empty } from "@/components/ui";
import { Icon } from "@/components/Icon";
import { LAB_LABEL, type ComponentRow } from "@/lib/types";

export const metadata: Metadata = { title: "Search" };
export const dynamic = "force-dynamic";

export default async function Search({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  await requireProfile();
  const q = ((await searchParams).q ?? "").trim().replace(/[%_,()]/g, "").slice(0, 60);
  const sb = await createClient();
  let cur: { id: string; title: string; department: string | null }[] = [];
  let comps: Pick<ComponentRow, "id" | "name" | "lab_type" | "status">[] = [];
  let schools: { id: string; name: string }[] = [];
  let courses: { id: string; title: string; code: string | null }[] = [];
  if (q.length >= 2) {
    const like = `%${q}%`;
    const [a, b, c, d] = await Promise.all([
      sb.from("curriculums").select("id,title,department").eq("status", "published").ilike("title", like).limit(10),
      sb.from("components").select("id,name,lab_type,status").in("status", ["verified", "community"]).ilike("name", like).limit(10),
      sb.from("institutions").select("id,name").eq("kind", "school").ilike("name", like).limit(10),
      sb.from("courses").select("id,title,code").ilike("title", like).limit(10),
    ]);
    cur = a.data ?? []; comps = (b.data ?? []) as typeof comps; schools = c.data ?? []; courses = d.data ?? [];
  }
  const none = !cur.length && !comps.length && !schools.length && !courses.length;
  const Group = ({ title, children }: { title: string; children: React.ReactNode }) => <section><div className="t-eyebrow" style={{ marginBottom: 8 }}>{title}</div><div className="list">{children}</div></section>;
  return (
    <main className="screen">
      <form action="/search" className="page-head" role="search">
        <div className="grow" style={{ position: "relative" }}><input className="input" name="q" defaultValue={q} placeholder="Search courses, components, schools" aria-label="Search" autoFocus /></div>
        <button className="icon-btn" aria-label="Search"><Icon name="search" /></button>
      </form>
      <div className="stack-lg">
        {q.length < 2 ? <Empty icon="search" title="Search the platform" body="Find curriculums, courses, components and schools." />
          : none ? <Empty icon="search" title={`No results for "${q}"`} body="Try a different word, or check the spelling." />
          : <>
            {cur.length > 0 && <Group title="Curriculums">{cur.map((c) => <Link key={c.id} href={`/curriculum/${c.id}`} className="list-item"><span className="grow"><span className="list-title">{c.title}</span><span className="list-sub" style={{ display: "block" }}>{c.department}</span></span><Icon name="chevronRight" /></Link>)}</Group>}
            {courses.length > 0 && <Group title="Courses">{courses.map((c) => <Link key={c.id} href={`/course/${c.id}`} className="list-item"><span className="grow list-title">{c.code ? `${c.code} · ` : ""}{c.title}</span><Icon name="chevronRight" /></Link>)}</Group>}
            {comps.length > 0 && <Group title="Components">{comps.map((c) => <Link key={c.id} href={`/component/${c.id}`} className="list-item"><span className="grow"><span className="list-title">{c.name}</span><span className="list-sub" style={{ display: "block" }}>{LAB_LABEL[c.lab_type]}</span></span><Icon name="chevronRight" /></Link>)}</Group>}
            {schools.length > 0 && <Group title="Schools">{schools.map((s) => <Link key={s.id} href={`/school/${s.id}`} className="list-item"><span className="grow list-title">{s.name}</span><Icon name="chevronRight" /></Link>)}</Group>}
          </>}
      </div>
    </main>
  );
}
