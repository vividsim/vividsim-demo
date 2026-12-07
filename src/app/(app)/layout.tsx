import { redirect } from "next/navigation";
import "@/styles/app.css";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import AppShell from "@/components/app/AppShell";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const profile = await requireProfile();
  if (!profile.onboarded) redirect("/onboarding");
  const supabase = await createClient();
  // the learner's most recent lab that belongs to a course: powers the floating Continue button
  const { data } = await supabase.from("scenes").select("id,title,topic_id").not("topic_id", "is", null).order("updated_at", { ascending: false }).limit(1);
  const last = data?.[0];
  let active: { id: string; title: string } | null = null;
  if (last?.topic_id) {
    const { data: prog } = await supabase.from("progress").select("completed_at").eq("topic_id", last.topic_id).maybeSingle();
    if (!prog?.completed_at) active = { id: last.id, title: last.title };
  }
  return <AppShell active={active}>{children}</AppShell>;
}
