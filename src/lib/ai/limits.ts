import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

const bursts = new Map<string, number[]>();

export class RateLimited extends Error { constructor(public retryAfter: number, message: string) { super(message); } }

/** Authenticates, applies a short burst limit and the per-user daily limit (via the bump_ai_usage RPC). */
export async function guard(kind: "tutor" | "generate" | "parse" | "insight"): Promise<{ userId: string } | NextResponse> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
  const now = Date.now();
  const hits = (bursts.get(data.user.id) ?? []).filter((t) => now - t < 20000);
  if (hits.length >= 8) return NextResponse.json({ error: "You're going quickly. Wait a few seconds and try again.", retryAfter: 20 }, { status: 429 });
  hits.push(now);
  bursts.set(data.user.id, hits);
  const env = { tutor: "AI_DAILY_LIMIT_TUTOR", insight: "AI_DAILY_LIMIT_TUTOR", generate: "AI_DAILY_LIMIT_GENERATE", parse: "AI_DAILY_LIMIT_PARSE" }[kind];
  const lim = Number(process.env[env] ?? { tutor: 60, insight: 60, generate: 15, parse: 5 }[kind]);
  const { data: ok, error } = await supabase.rpc("bump_ai_usage", { k: kind === "insight" ? "tutor" : kind, lim });
  if (error) return NextResponse.json({ error: "Usage tracking isn't set up yet. Run the database migration." }, { status: 503 });
  if (ok === false) return NextResponse.json({ error: "You've reached today's AI limit for this feature. It resets tomorrow.", retryAfter: 3600 }, { status: 429 });
  return { userId: data.user.id };
}

export function errorResponse(e: unknown): NextResponse {
  const err = e as { message?: string; status?: number; retryAfter?: number };
  return NextResponse.json({ error: err.message || "Something went wrong.", retryAfter: err.retryAfter }, { status: err.status && err.status >= 400 ? err.status : 500 });
}
