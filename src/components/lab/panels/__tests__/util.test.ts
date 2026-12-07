import { describe, it, expect } from "vitest";
import { snapSeries, posToValue, valueToPos, lockReason, FILTERS, formatValue } from "../util";

describe("panel utils", () => {
  it("snaps to E12 across decades", () => {
    expect(snapSeries(460, "E12")).toBe(470);
    expect(snapSeries(1000, "E12")).toBe(1000);
    expect(snapSeries(0.0000104, "E12")).toBeCloseTo(0.000010, 9);
    expect(snapSeries(5000, "E6")).toBe(4700);
  });
  it("log slider round-trips", () => {
    const e = { min: 1, max: 1e6, log: true, series: "none" as const };
    expect(valueToPos(1000, e)).toBeCloseTo(0.5, 6);
    expect(posToValue(0.5, e)).toBeCloseTo(1000, 3);
    expect(posToValue(0, e)).toBe(1);
    expect(posToValue(1, e)).toBe(1e6);
  });
  it("linear slider honours step and bounds", () => {
    const e = { min: 0, max: 10, log: false, series: "none" as const, step: 0.5 };
    expect(posToValue(0.33, e)).toBe(3.5);
    expect(posToValue(2, e)).toBe(10);
  });
  it("locks parts in guided mode only", () => {
    expect(lockReason({ mode: "goal", specId: "x", stepAllow: ["y"] })).toBeNull();
    expect(lockReason({ mode: "guided", specId: "x", stepAllow: ["y"] })).toMatch(/Locked/);
    expect(lockReason({ mode: "guided", specId: "y", stepAllow: ["y"] })).toBeNull();
    expect(lockReason({ mode: "guided", specId: "y" })).toBeNull();
  });
  it("has filters for every lab type and formats values", () => {
    expect(Object.keys(FILTERS).sort()).toEqual(["electronics", "mechanical", "structural"]);
    expect(formatValue(0.0000001, "F", 1e6)).toBe("0.1 F");
    expect(formatValue(4700, "Ω")).toBe("4.7k Ω");
  });
});
