import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const next = url.searchParams.get("next") || "/home";
  const safeNext = next.startsWith("/") && !next.startsWith("//") ? next : "/home";
  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) return NextResponse.redirect(`${url.origin}/login?error=auth`);
    const { data } = await supabase.auth.getUser();
    if (data.user) {
      // the profile row is created by a database trigger; make sure it exists anyway
      await supabase.from("profiles").upsert({ id: data.user.id, name: data.user.user_metadata?.full_name ?? data.user.user_metadata?.name ?? "" }, { onConflict: "id", ignoreDuplicates: true });
      const { data: p } = await supabase.from("profiles").select("onboarded").eq("id", data.user.id).maybeSingle();
      if (p && !p.onboarded && !safeNext.startsWith("/reset-password")) return NextResponse.redirect(`${url.origin}/onboarding`);    }
  }
  return NextResponse.redirect(`${url.origin}${safeNext}`);
}
