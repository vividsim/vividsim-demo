import type { Metadata } from "next";
import Link from "next/link";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { Empty } from "@/components/ui";
import { relTime } from "@/lib/time";
import ReportActions from "@/components/admin/ReportActions";
import type { ReportRow } from "@/lib/types";

export const metadata: Metadata = { title: "Reports" };
export const dynamic = "force-dynamic";

export default async function Reports({ searchParams }: { searchParams: Promise<{ s?: string }> }) {
  await requireStaff();
  const status = (await searchParams).s === "closed" ? "closed" : "open";
  const sb = await createClient();
  let q = sb.from("reports").select("*").order("created_at", { ascending: false }).limit(100);
  q = status === "open" ? q.eq("status", "open") : q.neq("status", "open");
  const { data } = await q;
  const rows = (data ?? []) as ReportRow[];
  const hrefFor = (r: ReportRow) => r.target_type === "component" ? `/component/${r.target_id}` : r.target_type === "curriculum" ? `/curriculum/${r.target_id}` : null;
  return (
    <div className="stack-lg">
      <h1 className="t-title">Reports</h1>
      <div className="chips"><Link href="/admin/reports" className={`chip ${status === "open" ? "chip--on" : "chip--outline"}`}>Open</Link><Link href="/admin/reports?s=closed" className={`chip ${status === "closed" ? "chip--on" : "chip--outline"}`}>Handled</Link></div>
      {rows.length ? rows.map((r) => (
        <article key={r.id} className="card stack">
          <div className="row wrap"><span className="badge">{r.target_type}</span><span className="t-heading grow">{r.reason}</span><span className="t-caption t-muted">{relTime(r.created_at)}</span></div>
          {r.details && <p className="t-body">{r.details}</p>}
          {hrefFor(r) && <Link className="t-body" href={hrefFor(r)!}>Open reported item</Link>}
          {r.status === "open" ? <ReportActions report={r} /> : <div className="t-caption t-muted">{r.status}{r.resolution ? `: ${r.resolution}` : ""}</div>}
        </article>
      )) : <Empty icon="flag" title={status === "open" ? "No open reports" : "Nothing handled yet"} />}
    </div>
  );
}
