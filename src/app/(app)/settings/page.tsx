import type { Metadata } from "next";
import Link from "next/link";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { Icon } from "@/components/Icon";
import SettingsForm from "@/components/app/SettingsForm";

export const metadata: Metadata = { title: "Settings" };
export const dynamic = "force-dynamic";

export default async function Settings() {
  const p = await requireProfile();
  const sb = await createClient();
  const [{ data: auth }, { data: schools }] = await Promise.all([sb.auth.getUser(), sb.from("institutions").select("id,name").eq("kind", "school").order("name")]);
  return (
    <main className="screen">
      <header className="page-head"><Link href="/profile" className="icon-btn" aria-label="Back"><Icon name="chevronLeft" /></Link><h1 className="t-title grow">Settings</h1></header>
      <SettingsForm profile={p} email={auth.user?.email ?? ""} schools={schools ?? []} />
    </main>
  );
}
