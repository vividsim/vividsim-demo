import { NextResponse } from "next/server";
import { z } from "zod";
import { guard, errorResponse } from "@/lib/ai/limits";
import { getProvider } from "@/lib/ai/provider";
import { TutorContextSchema, minimise } from "@/lib/ai/context";
import { buildSystemPrompt, contextBlock } from "@/lib/ai/tutorPrompt";

const Body = TutorContextSchema.and(z.object({ event: z.object({ severity: z.string().max(12), cause: z.string().max(80), message: z.string().max(240), partId: z.string().max(40).optional() }).optional() }));
const Out = z.object({ text: z.string().max(400), partIds: z.array(z.string()).max(4).default([]), useful: z.boolean().default(true) });

export async function POST(req: Request) {
  const g = await guard("insight");
  if (g instanceof NextResponse) return g;
  try {
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ insight: null });
    const { event, ...ctx0 } = parsed.data as z.infer<typeof Body>;
    const ctx = TutorContextSchema.parse(minimise({ ...ctx0, learner: { ...ctx0.learner, help: "nudge" } }));
    const provider = await getProvider();
    const out = await provider.generateJSON({
      system: `${buildSystemPrompt(ctx)}\nWrite ONE proactive insight of at most 2 short sentences about what just happened, citing the numbers, ending with a guiding question. Reply as JSON {"text": string, "partIds": string[], "useful": boolean}. useful=false if there is nothing worth saying.`,
      user: `${contextBlock(ctx)}\nEVENT: ${JSON.stringify(event ?? null)}`,
      schema: Out, temperature: 0.4, maxTokens: 300,
    });
    const valid = new Set(ctx.scene.parts.map((p) => p.id));
    if (!out.useful || !out.text.trim()) return NextResponse.json({ insight: null });
    return NextResponse.json({ insight: { text: out.text, partIds: out.partIds.filter((i) => valid.has(i)), cause: event?.cause ?? "stuck" } });
  } catch (e) { return errorResponse(e); }
}

export const maxDuration = 60;
