import Link from "next/link";
import type { Metadata } from "next";
import { requireProfile, isStaff, isReviewer } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { Icon } from "@/components/Icon";
import { Empty, SectionHead } from "@/components/ui";

export const metadata: Metadata = { title: "Profile" };
export const dynamic = "force-dynamic";

function streakOf(days: string[]): number {
  const set = new Set(days);
  const d = new Date();
  const key = (x: Date) => x.toISOString().slice(0, 10);
  if (!set.has(key(d))) d.setDate(d.getDate() - 1); // today not yet active does not break the streak
  let n = 0;
  while (set.has(key(d))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}

export default async function Profile() {
  const p = await requireProfile();
  const sb = await createClient();
  const since = new Date(); since.setDate(since.getDate() - 41);
  const [prog, days, badges, earned] = await Promise.all([
    sb.from("progress").select("xp,completed_at,percent").eq("user_id", p.id),
    sb.from("activity_days").select("day").eq("user_id", p.id).gte("day", since.toISOString().slice(0, 10)),
    sb.from("badges").select("id,name,description"),
    sb.from("user_badges").select("badge_id").eq("user_id", p.id),
  ]);
  const rows = (prog.data ?? []) as { xp: number; completed_at: string | null }[];
  const xp = rows.reduce((a, r) => a + r.xp, 0);
  const done = rows.filter((r) => r.completed_at).length;
  const dayList = ((days.data ?? []) as { day: string }[]).map((d) => d.day);
  const have = new Set(((earned.data ?? []) as { badge_id: string }[]).map((e) => e.badge_id));
  const allBadges = (badges.data ?? []) as { id: string; name: string; description: string | null }[];
  const cells = Array.from({ length: 42 }, (_, i) => { const d = new Date(); d.setDate(d.getDate() - (41 - i)); return d.toISOString().slice(0, 10); });
  const dset = new Set(dayList);

  return (
    <main className="screen">
      <header className="page-head"><h1 className="t-title grow">Profile</h1><Link href="/settings" className="icon-btn" aria-label="Settings"><Icon name="settings" /></Link></header>
      <div className="stack-lg">
        <div className="row"><span className="avatar" style={{ width: 56, height: 56, fontSize: 22 }}>{p.name.slice(0, 1).toUpperCase()}</span><div><div className="t-heading">{p.name}</div><div className="t-body t-muted">{[p.school, p.department, p.level ? `${p.level} level` : null].filter(Boolean).join(" · ") || "Add your school in Settings"}</div></div></div>
        <div className="statgrid">
          <div className="stat"><div className="stat__v">{xp}</div><div className="stat__l">XP</div></div>
          <div className="stat"><div className="stat__v">{streakOf(dayList)}</div><div className="stat__l">Day streak</div></div>
          <div className="stat"><div className="stat__v">{done}</div><div className="stat__l">Labs done</div></div>
        </div>
        <section>
          <SectionHead title="Last 6 weeks" />
          <div className="week" role="img" aria-label={`${dset.size} active days in the last 6 weeks`} style={{ display: "grid", gridTemplateColumns: "repeat(7,1fr)", gap: 6 }}>
            {cells.map((c) => <span key={c} title={c} style={{ aspectRatio: "1", borderRadius: 6, background: dset.has(c) ? "var(--accent)" : "var(--fill)" }} />)}
          </div>
        </section>
        <section>
          <SectionHead title="Badges" />
          {allBadges.length ? (
            <div className="list">{allBadges.map((b) => <div key={b.id} className="list-item" style={{ opacity: have.has(b.id) ? 1 : 0.45 }}><span className="avatar"><Icon name="trophy" /></span><span className="grow"><span className="list-title">{b.name}</span><span className="list-sub" style={{ display: "block" }}>{b.description}</span></span>{have.has(b.id) && <span className="badge">Earned</span>}</div>)}</div>
          ) : <Empty icon="trophy" title="No badges yet" body="Badges you earn by completing labs show up here." />}
        </section>
        {(isStaff(p) || isReviewer(p)) && <Link href={isStaff(p) ? "/admin" : "/admin/review"} className="btn btn--soft btn--block"><Icon name="dashboard" size={18} /> {isStaff(p) ? "Staff dashboard" : "Review queue"}</Link>}
      </div>
    </main>
  );
}
