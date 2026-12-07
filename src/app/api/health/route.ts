import { NextResponse } from "next/server";
import { r2Configured } from "@/lib/r2";

/** Which services are configured. Booleans only, never secrets. */
export async function GET() {
  return NextResponse.json({
    supabase: !!(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY),
    supabaseService: !!process.env.SUPABASE_SERVICE_ROLE_KEY,
    ai: process.env.AI_PROVIDER === "mock" ? "mock" : !!process.env.GEMINI_API_KEY,
    r2: r2Configured(),
    site: !!process.env.NEXT_PUBLIC_SITE_URL,
  });
}
