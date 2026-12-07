import { NextResponse } from "next/server";
import { z } from "zod";
import { guard, errorResponse } from "@/lib/ai/limits";
import { getProvider } from "@/lib/ai/provider";
import { generateSpec } from "@/lib/ai/generateSpec";
import { createClient } from "@/lib/supabase/server";

const Body = z.object({ prompt: z.string().min(3).max(400), labType: z.enum(["electronics", "structural", "mechanical"]), forceNew: z.boolean().optional() });

export async function POST(req: Request) {
  const g = await guard("generate");
  if (g instanceof NextResponse) return g;
  try {
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "Describe the part in a sentence (3-400 characters)." }, { status: 400 });
    const { prompt, labType, forceNew } = parsed.data;
    const supabase = await createClient();
    if (!forceNew) {
      // Library first: reuse a verified part if one matches.
      const words = prompt.toLowerCase().replace(/[^a-z0-9µ ]/g, " ").split(/\s+/).filter((w) => w.length > 2).slice(0, 4);
      if (words.length) {
        const { data } = await supabase.from("components").select("*").eq("lab_type", labType).eq("status", "verified").ilike("name", `%${words[0]}%`).limit(10);
        const hit = (data ?? []).find((c) => words.filter((w) => String(c.name).toLowerCase().includes(w)).length >= Math.min(2, words.length));
        if (hit) return NextResponse.json({ match: hit, checks: [] });
      }
    }
    const provider = await getProvider();
    const r = await generateSpec(provider, prompt, labType);
    return NextResponse.json({ spec: r.spec, checks: r.checks, error: r.error });
  } catch (e) { return errorResponse(e); }
}

export const maxDuration = 60;
