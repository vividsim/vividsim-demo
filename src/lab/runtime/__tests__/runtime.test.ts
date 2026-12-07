import { describe, it, expect } from "vitest";
import { mergeEvents, shouldInsight, pickNewer, firstFault } from "../events";
import type { EngineEvent } from "../../types";

const ev = (cause: string, t: number, severity: EngineEvent["severity"] = "warn"): EngineEvent => ({ cause, t, severity, message: cause });

describe("runtime helpers", () => {
  it("dedupes events by cause and keeps order", () => {
    const m = mergeEvents([ev("a", 1)], [ev("a", 2), ev("b", 3)]);
    expect(m.map((e) => e.cause)).toEqual(["a", "b"]);
    expect(m[0].t).toBe(2);
  });
  it("finds the first fault", () => { expect(firstFault([ev("a", 1), ev("b", 2, "fault")])?.cause).toBe("b"); });
  it("rate limits and respects dismissed causes and the setting", () => {
    const base = { event: ev("led:over", 1), now: 200000, lastAt: 0, dismissed: [] as string[], enabled: true };
    expect(shouldInsight(base)).toBe(true);
    expect(shouldInsight({ ...base, lastAt: 150000 })).toBe(false);
    expect(shouldInsight({ ...base, dismissed: ["led:over"] })).toBe(false);
    expect(shouldInsight({ ...base, enabled: false })).toBe(false);
    expect(shouldInsight({ ...base, event: ev("x", 1, "info") })).toBe(false);
  });
  it("picks the newer copy", () => {
    expect(pickNewer({ updatedAt: 5 }, { updatedAt: 9 })?.updatedAt).toBe(9);
    expect(pickNewer({ updatedAt: 9 }, null)?.updatedAt).toBe(9);
    expect(pickNewer(null, null)).toBeNull();
  });
});
