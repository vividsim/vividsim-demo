import { describe, it, expect } from "vitest";
import { minimise, TutorContextSchema } from "../context";
import { parsePartsLine, buildSystemPrompt } from "../tutorPrompt";
import { generateSpec } from "../generateSpec";
import type { AIProvider } from "../provider";

const ctx = TutorContextSchema.parse({
  lab: { type: "electronics", mode: "goal" },
  scene: { parts: [{ id: "R1", spec: "resistor", type: "resistor", params: { resistance: 220 } }, { id: "D1", spec: "led", type: "led", params: {} }], connections: [["B.+", "R1.a"]] },
  sim: { state: "running", t: 1, readings: [] }, goals: [{ id: "g", ok: false, value: "31.8 mA" }], recent_actions: [], learner: { level: 200, help: "nudge" },
});

describe("tutor grounding", () => {
  it("rejects part ids that are not in the context", () => {
    const r = parsePartsLine("Look at R1.\nPARTS: R1, ZZ9", ctx);
    expect(r.partIds).toEqual(["R1"]);
    expect(r.text).toBe("Look at R1.");
  });
  it("prompt reflects mode and help level", () => {
    const p = buildSystemPrompt(ctx);
    expect(p).toMatch(/GOAL-GUIDED/);
    expect(p).toMatch(/NUDGE/);
  });
  it("minimise strips personal fields", () => {
    const m = JSON.stringify(minimise({ name: "David", email: "d@x.com", school: "S", scene: { a: 1 } }));
    expect(m).not.toMatch(/David|d@x|"S"/);
    expect(m).toMatch(/scene/);
  });
});

const good = { id: "res-1k", kind: "component", labType: "electronics", schemaVersion: 1, name: "Resistor", parts: [{ name: "Body", shape: "cylinder", radius: 1.5, height: 6, color: "#c9a27a" }], pins: [{ name: "a", at: [-4, 0, 0] }, { name: "b", at: [4, 0, 0] }], model: { type: "resistor", resistance: 1000 }, info: { summary: "x" } };
const bad = { ...good, model: { type: "flux-capacitor" } };

describe("generateSpec", () => {
  const fake = (replies: unknown[]): AIProvider & { calls: number } => { let i = 0; const p = { name: "fake", calls: 0, async generateJSON() { p.calls++; return replies[Math.min(i++, replies.length - 1)] as never; }, async generateText() { return ""; } }; return p; };
  it("retries after an invalid spec, then succeeds", async () => {
    const p = fake([bad, good]);
    const r = await generateSpec(p, "a 1k resistor", "electronics");
    expect(r.spec).toBeTruthy();
    expect(r.attempts).toBe(2);
  });
  it("gives up after 3 tries with a short message", async () => {
    const p = fake([bad]);
    const r = await generateSpec(p, "weird", "electronics");
    expect(r.spec).toBeUndefined();
    expect(r.error).toBeTruthy();
    expect(p.calls).toBe(3);
  });
});
