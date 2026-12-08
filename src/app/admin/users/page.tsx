import type { Metadata } from "next";
import Link from "next/link";
import { requireStaff, hasRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { Empty } from "@/components/ui";
import { relTime } from "@/lib/time";
import UserRow from "@/components/admin/UserRow";
import type { Profile } from "@/lib/types";

export const metadata: Metadata = { title: "Users and roles" };
export const dynamic = "force-dynamic";

export default async function Users({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const me = await requireStaff();
  const q = ((await searchParams).q ?? "").trim().replace(/[%_,()]/g, "").slice(0, 60);
  const sb = await createClient();
  let query = sb.from("profiles").select("*").order("created_at", { ascending: false }).limit(50);
  if (q) query = query.ilike("name", `%${q}%`);
  const { data } = await query;
  const rows = (data ?? []) as Profile[];
  return (
    <div className="stack-lg">
      <h1 className="t-title">Users and roles</h1>
      <form action="/admin/users" role="search"><input className="input" name="q" defaultValue={q} placeholder="Search by name" aria-label="Search users" /></form>
      {rows.length ? (
        <div className="table-wrap"><table className="table">
          <thead><tr><th>Name</th><th>School</th><th>Joined</th><th>Roles</th><th>Status</th></tr></thead>
          <tbody>{rows.map((u) => <UserRow key={u.id} user={u} isSelf={u.id === me.id} canRole={hasRole(me, "staff")} joined={relTime(u.created_at)} />)}</tbody>
        </table></div>
      ) : <Empty icon="users" title="No users found" />}
      <p className="t-caption t-muted">Only users with the staff role can change roles. Moderators can suspend. To create the first staff user, see the setup guide.</p>
      <Link href="/admin/audit" className="t-body">View audit log</Link>
    </div>
  );
}
