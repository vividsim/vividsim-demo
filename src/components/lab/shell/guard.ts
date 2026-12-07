import type { LabTemplate, LabMode } from "@/lab/types";

export type GuardAction = { type: "place"; specId: string } | { type: "tool"; tool: "select" | "wire" | "probe" | "parts" };
export interface GuardState { mode: LabMode; template: LabTemplate | null; stepIndex: number }

/** Strict Guided mode blocks out-of-step actions with a plain reason. Other modes never block. */
export function guardAction(s: GuardState, a: GuardAction): { ok: true } | { ok: false; reason: string } {
  if (s.mode !== "guided" || !s.template) return { ok: true };
  const step = s.template.steps[s.stepIndex];
  if (!step) return { ok: true };
  const n = s.stepIndex + 1;
  if (a.type === "place") {
    const allow = step.allow?.parts;
    if (allow && allow.length && !allow.includes(a.specId)) return { ok: false, reason: `Not yet — step ${n} doesn't use this part.` };
  }
  if (a.type === "tool") {
    const allow = step.allow?.tools;
    if (allow && !allow.includes(a.tool) && a.tool !== "select") return { ok: false, reason: `The ${a.tool} tool unlocks at the step that needs it.` };
  }
  return { ok: true };
}
