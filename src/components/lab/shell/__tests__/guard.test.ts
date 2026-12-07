import { describe, it, expect } from "vitest";
import { guardAction } from "../guard";
import type { LabTemplate } from "@/lab/types";

const tpl: LabTemplate = { labType: "electronics", startScene: { labType: "electronics", parts: [], connections: [] }, goals: [], allowedParts: [], steps: [
  { id: "s1", instruction: "Place a resistor", check: { type: "running" }, allow: { parts: ["resistor"], tools: ["select", "parts"] } },
  { id: "s2", instruction: "Wire it", check: { type: "running" }, allow: { tools: ["wire"] } },
] };

describe("guardAction", () => {
  it("never blocks outside guided mode", () => {
    expect(guardAction({ mode: "goal", template: tpl, stepIndex: 0 }, { type: "place", specId: "led" }).ok).toBe(true);
  });
  it("blocks out-of-step parts with a reason", () => {
    const r = guardAction({ mode: "guided", template: tpl, stepIndex: 0 }, { type: "place", specId: "led" });
    expect(r.ok).toBe(false);
    expect(!r.ok && r.reason).toMatch(/step 1/);
    expect(guardAction({ mode: "guided", template: tpl, stepIndex: 0 }, { type: "place", specId: "resistor" }).ok).toBe(true);
  });
  it("locks tools until their step", () => {
    expect(guardAction({ mode: "guided", template: tpl, stepIndex: 0 }, { type: "tool", tool: "wire" }).ok).toBe(false);
    expect(guardAction({ mode: "guided", template: tpl, stepIndex: 1 }, { type: "tool", tool: "wire" }).ok).toBe(true);
    expect(guardAction({ mode: "guided", template: tpl, stepIndex: 0 }, { type: "tool", tool: "select" }).ok).toBe(true);
  });
  it("allows everything when steps are finished or missing", () => {
    expect(guardAction({ mode: "guided", template: tpl, stepIndex: 5 }, { type: "tool", tool: "probe" }).ok).toBe(true);
    expect(guardAction({ mode: "guided", template: null, stepIndex: 0 }, { type: "tool", tool: "probe" }).ok).toBe(true);
  });
});
