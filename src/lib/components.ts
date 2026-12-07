import { createClient } from "@/lib/supabase/client";
import type { LabType } from "@/lab/types";
import type { ComponentSpecT } from "@/lab/specSchema";
import { validateSpec } from "@/lab/validator";
import type { ComponentRow, Visibility } from "@/lib/types";

const order: Record<string, number> = { verified: 0, community: 1, unverified: 2, rejected: 3 };

/** Verified + community + the learner's own + public submitted parts. Verified first. */
export async function fetchComponents(labType: LabType, opts: { kind?: "component" | "instrument"; q?: string; mineOnly?: boolean } = {}): Promise<ComponentRow[]> {
  const supabase = createClient();
  const { data: auth } = await supabase.auth.getUser();
  let q = supabase.from("components").select("*").eq("lab_type", labType).limit(100);
  if (opts.kind) q = q.eq("kind", opts.kind);
  if (opts.q) q = q.ilike("name", `%${opts.q.replace(/[%_]/g, "")}%`);
  if (opts.mineOnly) { if (!auth.user) return []; q = q.eq("owner", auth.user.id); }
  const { data, error } = await q;
  if (error) throw new Error("Couldn't load parts. Check your connection and try again.");
  return ((data ?? []) as ComponentRow[]).filter((c) => c.status !== "rejected" || c.owner === auth.user?.id).sort((a, b) => order[a.status] - order[b.status] || a.name.localeCompare(b.name));
}

export async function fetchComponentBySlugOrId(id: string): Promise<ComponentRow | null> {
  const supabase = createClient();
  const isUuid = /^[0-9a-f-]{36}$/i.test(id);
  const { data } = await supabase.from("components").select("*").eq(isUuid ? "id" : "slug", id).maybeSingle();
  return (data as ComponentRow | null) ?? null;
}

export async function saveComponent(spec: ComponentSpecT, opts: { visibility?: Visibility } = {}): Promise<ComponentRow> {
  const v = validateSpec(spec);
  if (!v.ok || !v.spec) throw new Error("That part has problems and can't be saved: " + v.issues.filter((i) => !i.fixed).map((i) => i.message).join("; "));
  const supabase = createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw new Error("Please sign in to save parts.");
  const { data, error } = await supabase.from("components").insert({
    kind: v.spec.kind, lab_type: v.spec.labType, name: v.spec.name, spec: v.spec, owner: auth.user.id,
    visibility: opts.visibility ?? "private", status: "unverified",
  }).select("*").single();
  if (error) throw new Error("Couldn't save the part. Please try again.");
  return data as ComponentRow;
}

export async function submitForReview(id: string): Promise<void> {
  const { error } = await createClient().from("components").update({ submitted: true, visibility: "public" }).eq("id", id);
  if (error) throw new Error("Couldn't submit for review.");
}

export async function reportItem(target: { type: "component" | "curriculum" | "scene" | "user"; id: string }, reason: string, details?: string): Promise<void> {
  const supabase = createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw new Error("Please sign in to report content.");
  const { error } = await supabase.from("reports").insert({ reporter: auth.user.id, target_type: target.type, target_id: target.id, reason, details: details ?? null });
  if (error) throw new Error("Couldn't send the report.");
}
