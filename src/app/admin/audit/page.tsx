import type { Metadata } from "next";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { Empty } from "@/components/ui";

export const metadata: Metadata = { title: "Audit log" };
export const dynamic = "force-dynamic";

export default async function Audit() {
  await requireStaff();
  const sb = await createClient();
  const { data } = await sb.from("audit_log").select("*").order("created_at", { ascending: false }).limit(200);
  const rows = (data ?? []) as { id: number; actor: string | null; action: string; target_type: string | null; target_id: string | null; meta: unknown; created_at: string }[];
  const ids = [...new Set(rows.map((r) => r.actor).filter(Boolean))] as string[];
  const { data: names } = ids.length ? await sb.from("profiles").select("id,name").in("id", ids) : { data: [] };
  const nm = new Map(((names ?? []) as { id: string; name: string }[]).map((n) => [n.id, n.name]));
  return (
    <div className="stack-lg">
      <h1 className="t-title">Audit log</h1>
      {rows.length ? (
        <div className="table-wrap"><table className="table"><thead><tr><th>When</th><th>Who</th><th>Action</th><th>Target</th><th>Details</th></tr></thead>
          <tbody>{rows.map((r) => <tr key={r.id}><td style={{ whiteSpace: "nowrap" }}>{new Date(r.created_at).toLocaleString()}</td><td>{r.actor ? nm.get(r.actor) ?? r.actor.slice(0, 8) : "-"}</td><td>{r.action}</td><td>{r.target_type} {r.target_id?.slice(0, 8)}</td><td className="t-caption">{r.meta ? JSON.stringify(r.meta) : ""}</td></tr>)}</tbody></table></div>
      ) : <Empty icon="list" title="No staff actions recorded yet" />}
    </div>
  );
}
