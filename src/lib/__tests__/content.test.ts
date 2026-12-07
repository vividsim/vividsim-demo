import { describe, it, expect } from "vitest";
import { toLabTemplate } from "../content";

describe("toLabTemplate", () => {
  it("falls back to an empty template for the suggested lab type", () => {
    const t = toLabTemplate(null, "structural");
    expect(t.labType).toBe("structural");
    expect(t.startScene.parts).toEqual([]);
    expect(t.goals).toEqual([]);
  });
  it("maps a row", () => {
    const t = toLabTemplate({ id: "1", owner: "u", lab_type: "electronics", start_scene: { labType: "electronics", parts: [], connections: [] }, goals: [{ id: "g", label: "x", check: { type: "running" } }], steps: [], allowed_parts: ["led"] }, "mechanical");
    expect(t.labType).toBe("electronics");
    expect(t.allowedParts).toEqual(["led"]);
    expect(t.goals).toHaveLength(1);
  });
});
