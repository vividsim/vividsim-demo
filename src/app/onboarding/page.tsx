import { redirect } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import OnboardingFlow from "@/components/app/OnboardingFlow";

export default async function OnboardingPage() {
  const profile = await requireProfile();
  if (profile.onboarded) redirect("/home");
  const supabase = await createClient();
  const { data: schools } = await supabase.from("institutions").select("id,name,kind,parent_id").order("name").limit(300);
  return <OnboardingFlow profile={profile} institutions={(schools ?? []) as { id: string; name: string; kind: "school" | "faculty" | "department"; parent_id: string | null }[]} />;
}
