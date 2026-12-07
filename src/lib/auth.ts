import { redirect } from "next/navigation";
import { createAdmin, createClient } from "@/lib/supabase/server";
import type { Profile, Role } from "@/lib/types";

/** Server-side: the signed-in user's profile, or null. */
export async function getProfile(): Promise<Profile | null> {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return null;
  const { data } = await supabase.from("profiles").select("*").eq("id", auth.user.id).maybeSingle();
  return (data as Profile | null) ?? null;
}

export async function requireProfile(): Promise<Profile> {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect("/login");
  let { data, error } = await supabase.from("profiles").select("*").eq("id", auth.user.id).maybeSingle();
  if (!data && !error) {
    // Signed in but no profile row (account created before the schema/trigger existed). Create it once.
    try {
      const m = auth.user.user_metadata ?? {};
      await createAdmin().from("profiles").upsert({ id: auth.user.id, name: m.full_name ?? m.name ?? "" }, { onConflict: "id", ignoreDuplicates: true });
      ({ data, error } = await supabase.from("profiles").select("*").eq("id", auth.user.id).maybeSingle());
    } catch { /* falls through to the error page */ }
  }
  // Never bounce to /login here: a signed-in user would be sent straight back and loop.
  if (!data) redirect(`/account-error${error ? `?reason=${encodeURIComponent(error.message.slice(0, 200))}` : ""}`);
  const p = data as Profile;
  if (p.suspended) redirect("/suspended");
  return p;
}

export const isStaff = (p: Pick<Profile, "roles"> | null) => !!p && (p.roles.includes("staff") || p.roles.includes("moderator"));
export const isReviewer = (p: Pick<Profile, "roles"> | null) => !!p && (p.roles.includes("staff") || p.roles.includes("reviewer"));
export const hasRole = (p: Pick<Profile, "roles"> | null, r: Role) => !!p && p.roles.includes(r);

/** Staff-only pages. Staff = roles include "staff" or "moderator". Reviewers may only enter /admin/review. */
export async function requireStaff(): Promise<Profile> {
  const p = await requireProfile();
  if (!isStaff(p)) redirect("/home");
  return p;
}
export async function requireReviewer(): Promise<Profile> {
  const p = await requireProfile();
  if (!isReviewer(p) && !isStaff(p)) redirect("/home");
  return p;
}
