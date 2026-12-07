import { NextResponse } from "next/server";
import { z } from "zod";
import { guard, errorResponse } from "@/lib/ai/limits";
import { getProvider } from "@/lib/ai/provider";
import { TutorContextSchema, minimise } from "@/lib/ai/context";
import { buildSystemPrompt, contextBlock, parsePartsLine } from "@/lib/ai/tutorPrompt";

const Body = z.object({
  message: z.string().min(1).max(1200),
  helpLevel: z.enum(["nudge", "hint", "walkthrough"]).default("nudge"),
  context: TutorContextSchema,
  history: z.array(z.object({ role: z.enum(["user", "assistant"]), text: z.string().max(1500) })).max(12).default([]),
});

export async function POST(req: Request) {
  const g = await guard("tutor");
  if (g instanceof NextResponse) return g;
  try {
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "That request was too large or malformed." }, { status: 400 });
    const b = parsed.data;
    const ctx = TutorContextSchema.parse(minimise({ ...b.context, learner: { ...b.context.learner, help: b.helpLevel } }));
    const provider = await getProvider();
    const text = await provider.generateText({
      system: `${buildSystemPrompt(ctx)}\n\n${contextBlock(ctx)}`,
      messages: [...b.history.slice(-8), { role: "user", text: b.message }],
      temperature: 0.5, maxTokens: b.helpLevel === "walkthrough" ? 900 : 450,
    });
    const out = parsePartsLine(text, ctx);
    return NextResponse.json({ text: out.text, partIds: out.partIds, actions: /formula|=|÷|×/.test(out.text) ? ["show-formula"] : [] });
  } catch (e) { return errorResponse(e); }
}

export const maxDuration = 60;
