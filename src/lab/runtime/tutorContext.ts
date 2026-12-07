import type { TutorContext } from "@/lib/ai/context";
import { useLab } from "../store";
import { select } from "../goals";

/** Build the structured lab description sent to the tutor (design doc p.28). No personal data. */
export function buildTutorContext(opts: { help?: "nudge" | "hint" | "walkthrough"; level?: number | null; trust?: Record<string, "unverified" | "community" | "verified" | "rejected"> } = {}): TutorContext {
  const s = useLab.getState();
  const steps = s.template?.steps ?? [];
  const step = steps[s.stepState.current];
  return {
    lab: { type: s.labType, mode: s.mode, course: s.course?.courseTitle ?? null, topic: s.course?.topicTitle ?? null, step: s.mode === "guided" ? s.stepState.current + 1 : null, stepText: s.mode === "guided" ? step?.instruction ?? null : null },
    scene: {
      parts: s.scene.parts.slice(0, 120).map((p) => {
        const st = s.snapshot?.parts[p.id];
        return { id: p.id, spec: p.spec, label: p.label, type: p.type, params: p.params as Record<string, number | string | boolean>, state: st?.values, status: st?.status, trust: opts.trust?.[p.spec] ?? s.specs[p.spec]?.status };
      }),
      connections: s.scene.connections.slice(0, 300).map((c) => [`${c.a.part}.${c.a.pin}`, `${c.b.part}.${c.b.pin}`] as [string, string]),
    },
    sim: {
      state: s.run, t: s.simTime,
      readings: s.readings.slice(-40).map((r) => ({ pt: r.point, v: r.value, unit: r.unit })),
      notes: s.snapshot?.notes.slice(0, 10), fault: s.fault?.message,
    },
    goals: (s.template?.goals ?? []).map((g) => { const r = s.goalResults.find((x) => x.id === g.id); return { id: g.id, label: g.label, ok: !!r?.ok, value: r?.detail }; }),
    recent_actions: s.actions.slice(-12),
    learner: { level: opts.level ?? null, help: opts.help ?? "nudge" },
  };
}
export { select };
