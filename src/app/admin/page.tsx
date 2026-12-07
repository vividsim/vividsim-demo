import Link from "next/link";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import PromoteButton from "@/components/admin/PromoteButton";

export const dynamic = "force-dynamic";

export default async function Overview() {
  await requireStaff();
  const sb = await createClient();
  const head = { count: "exact" as const, head: true };
  const day = new Date(Date.now() - 864e5).toISOString();
  const [users, comps, pend, pendCur, reports, scenes] = await Promise.all([
    sb.from("profiles").select("id", head),
    sb.from("components").select("id", head),
    sb.from("components").select("id", head).eq("submitted", true),
    sb.from("curriculums").select("id", head).eq("status", "pending_review"),
    sb.from("reports").select("id", head).eq("status", "open"),
    sb.from("scenes").select("id", head).gte("updated_at", day),
  ]);
  const cards: [string, number | null, string?][] = [
    ["Users", users.count], ["Components", comps.count], ["Components to review", pend.count, "/admin/review"], ["Curriculums to review", pendCur.count, "/admin/review"],
    ["Open reports", reports.count, "/admin/reports"], ["Labs active (24h)", scenes.count],
  ];
  return (
    <div className="stack-lg">
      <h1 className="t-title">Overview</h1>
      <div className="stat-grid">
        {cards.map(([l, n, href]) => {
          const inner = <><div className="stat__n">{n ?? 0}</div><div className="t-caption t-muted">{l}</div></>;
          return href ? <Link key={l} href={href} className="stat">{inner}</Link> : <div key={l} className="stat">{inner}</div>;
        })}
      </div>
      <section className="card stack"><div className="t-heading">Promote popular community components</div><p className="t-body t-muted">Unverified components that many learners use are marked Community. This does not make them Verified.</p><PromoteButton /></section>
    </div>
  );
}
