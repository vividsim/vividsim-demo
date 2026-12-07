import { describe, it, expect } from "vitest";
import { wireCurrents } from "../flow";
import { GRID, snapPos, snapValue, pinWorldPosition, setExplode, buildSpecObject } from "../builders";
import type { Scene, Snapshot } from "../../types";
import type { ComponentSpecT } from "../../specSchema";
import { ComponentSpec } from "../../specSchema";

const w = (id: string, a: string, b: string) => { const [pa, pina] = a.split("."), [pb, pinb] = b.split("."); return { id, kind: "wire" as const, a: { part: pa, pin: pina }, b: { part: pb, pin: pinb }, params: {} }; };
const part = (id: string, type: string) => ({ id, spec: type, type, pos: [0, 0, 0] as [number, number, number], rot: 0, params: {} });

describe("wireCurrents", () => {
  it("series loop: every wire carries the loop current in the conventional direction", () => {
    const scene: Scene = { labType: "electronics", parts: [part("B", "battery"), part("R", "resistor")], connections: [w("w1", "B.+", "R.a"), w("w2", "R.b", "B.-")] };
    const snap = { t: 0, fault: false, parts: { B: { status: "ok", values: { i: 0.01 } }, R: { status: "ok", values: { i: 0.01 } } }, connections: {}, globals: {}, notes: [] } as Snapshot;
    const c = wireCurrents(scene, snap);
    expect(c.w1).toBeCloseTo(0.01, 9); // B+ -> R.a
    expect(c.w2).toBeCloseTo(0.01, 9); // R.b -> B-
  });
  it("returns zero without a snapshot", () => {
    expect(wireCurrents({ labType: "electronics", parts: [], connections: [] }, null)).toEqual({});
  });
});

describe("snapping and geometry helpers", () => {
  it("snaps to the lab grid", () => {
    expect(snapValue(12, 5)).toBe(10);
    expect(snapPos([130, 7, 51], "structural")).toEqual([150, 7, 50]);
    expect(GRID.mechanical).toBe(10);
  });
  const spec: ComponentSpecT = ComponentSpec.parse({
    id: "test-part", kind: "component", labType: "electronics", schemaVersion: 1, name: "Test",
    parts: [
      { name: "a", shape: "box", size: [4, 2, 4], layer: 0 }, { name: "b", shape: "cylinder", radius: 2, height: 3, layer: 2 },
      { name: "c", shape: "sphere", radius: 1 }, { name: "d", shape: "cone", radius: 1, height: 2 }, { name: "e", shape: "torus", radius: 3, tube: 0.5 },
      { name: "f", shape: "lathe", profile: [[1, 0], [2, 3]] }, { name: "g", shape: "gear", radius: 8, teeth: 12, height: 3 }, { name: "h", shape: "plate", size: [10, 1, 10] },
    ],
    pins: [{ name: "a", at: [5, 0, 0] }, { name: "b", at: [-5, 0, 0] }],
    model: { type: "resistor", resistance: 100 }, info: { summary: "x" },
  });
  it("builds every shape with a finite bounding box", async () => {
    const THREE = await import("three");
    const g = buildSpecObject(spec);
    const box = new THREE.Box3().setFromObject(g);
    expect(Number.isFinite(box.min.x) && Number.isFinite(box.max.y)).toBe(true);
    expect(g.children.filter((c) => !c.name.startsWith("pin:")).length).toBe(8);
  });
  it("explodes by layer and restores exactly", async () => {
    const g = buildSpecObject(spec);
    const b = g.children.find((c) => c.name === "b")!;
    const y0 = b.position.y;
    setExplode(g, 1);
    expect(b.position.y).toBeGreaterThan(y0);
    setExplode(g, 0);
    expect(b.position.y).toBe(y0);
  });
  it("pinWorldPosition honours rotation about y", () => {
    const p = pinWorldPosition({ pos: [100, 0, 0], rot: 90 }, spec, "a", "electronics")!;
    expect(p.x).toBeCloseTo(1, 5);
    expect(Math.abs(p.z)).toBeCloseTo(0.05, 5);
  });
});
