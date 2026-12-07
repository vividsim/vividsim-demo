import { z } from "zod";

/** The lab as structured data (design doc p.28). Built client-side, validated here. Never contains name/email/school. */
const PartState = z.object({
  id: z.string().max(40),
  spec: z.string().max(80),
  label: z.string().max(24).optional(),
  type: z.string().max(40),
  params: z.record(z.string(), z.union([z.number(), z.string().max(40), z.boolean()])).default({}),
  state: z.record(z.string(), z.number()).optional(),
  status: z.enum(["ok", "warn", "fault"]).optional(),
  trust: z.enum(["unverified", "community", "verified", "rejected"]).optional(),
});

export const TutorContextSchema = z.object({
  lab: z.object({
    type: z.enum(["electronics", "structural", "mechanical"]),
    mode: z.enum(["guided", "goal", "sandbox"]),
    course: z.string().max(120).nullable().optional(),
    topic: z.string().max(120).nullable().optional(),
    step: z.number().int().nullable().optional(),
    stepText: z.string().max(300).nullable().optional(),
  }),
  scene: z.object({
    parts: z.array(PartState).max(120),
    connections: z.array(z.tuple([z.string().max(60), z.string().max(60)])).max(300),
  }),
  sim: z.object({
    state: z.string().max(16),
    t: z.number(),
    readings: z.array(z.object({ pt: z.string().max(60), v: z.number(), unit: z.string().max(8).optional() })).max(40).default([]),
    notes: z.array(z.string().max(160)).max(10).optional(),
    fault: z.string().max(240).optional(),
  }),
  goals: z.array(z.object({ id: z.string().max(40), label: z.string().max(160).optional(), ok: z.boolean(), value: z.string().max(40).optional() })).max(20).default([]),
  recent_actions: z.array(z.string().max(120)).max(12).default([]),
  learner: z.object({ level: z.number().int().nullable().optional(), help: z.enum(["nudge", "hint", "walkthrough"]).default("nudge") }),
});
export type TutorContext = z.infer<typeof TutorContextSchema>;

/** Drop anything personal that a careless caller might have added, and cap sizes. */
export function minimise(ctx: unknown): unknown {
  const s = JSON.stringify(ctx, (k, v) => (["name", "email", "school", "faculty", "department", "userId", "user_id"].includes(k) ? undefined : v));
  return JSON.parse(s.length > 60000 ? "{}" : s);
}
