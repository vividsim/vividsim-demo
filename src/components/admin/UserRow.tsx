"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import type { Profile, Role } from "@/lib/types";

const ROLES: Role[] = ["creator", "school_admin", "reviewer", "moderator", "staff"];

export default function UserRow({ user, isSelf, canRole, joined }: { user: Profile; isSelf: boolean; canRole: boolean; joined: string }) {
  const [roles, setRoles] = useState<Role[]>(user.roles);
  const [suspended, setSuspended] = useState(user.suspended);
  const [err, setErr] = useState<string | null>(null);
  const router = useRouter();
  async function toggleRole(r: Role) {
    const next = roles.includes(r) ? roles.filter((x) => x !== r) : [...roles, r];
    if (isSelf && r === "staff" && !next.includes("staff") && !confirm("Remove your own staff access?")) return;
    const { error } = await createClient().rpc("staff_set_roles", { uid: user.id, new_roles: next });
    if (error) { setErr(error.message); return; }
    setErr(null); setRoles(next); router.refresh();
  }
  async function toggleSuspend() {
    const next = !suspended;
    if (next && !confirm(`Suspend ${user.name}? They will be signed out of the app.`)) return;
    const { error } = await createClient().rpc("staff_set_suspended", { uid: user.id, flag: next });
    if (error) { setErr(error.message); return; }
    setErr(null); setSuspended(next); router.refresh();
  }
  return (
    <tr>
      <td><b>{user.name}</b>{isSelf && " (you)"}{err && <div className="t-caption" role="alert" style={{ color: "var(--danger, #b3261e)" }}>{err}</div>}</td>
      <td>{[user.school, user.department].filter(Boolean).join(" · ") || "-"}</td>
      <td>{joined}</td>
      <td><div className="row wrap" style={{ gap: 6 }}>{ROLES.map((r) => <button key={r} disabled={!canRole} onClick={() => toggleRole(r)} aria-pressed={roles.includes(r)} className={`chip ${roles.includes(r) ? "chip--on" : "chip--outline"}`}>{r.replace("_", " ")}</button>)}</div></td>
      <td><button className={`btn btn--sm ${suspended ? "btn--soft" : "btn--ghost"}`} disabled={isSelf} onClick={toggleSuspend}>{suspended ? "Reinstate" : "Suspend"}</button></td>
    </tr>
  );
}
