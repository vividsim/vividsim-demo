import { describe, expect, it } from "vitest";
import { StructuralEngine } from "../structural";
import type { Connection, Part, Scene } from "../../lab/types";

const joint = (id: string, x: number, y: number, label?: string): Part => ({ id, spec: "joint", type: "joint", pos: [x, y, 0], rot: 0, params: {}, label });
const support = (id: string, kind: string): Part => ({ id, spec: "support", type: "support", pos: [0, 0, 0], rot: 0, params: { kind } });
const load = (id: string, fx: number, fy: number): Part => ({ id, spec: "load", type: "load", pos: [0, 0, 0], rot: 0, params: { fx, fy } });
const member = (id: string, a: string, b: string, params: Record<string, number | boolean | string> = {}): Connection =>
  ({ id, kind: "member", a: { part: a, pin: "j" }, b: { part: b, pin: "j" }, params });
const mate = (id: string, a: string, b: string): Connection =>
  ({ id, kind: "mate", a: { part: a, pin: "base" }, b: { part: b, pin: "j" }, params: {} });
const scene = (parts: Part[], connections: Connection[]): Scene => ({ labType: "structural", parts, connections });

function triangle(extra: Record<string, number> = {}, fy = -10000) {
  return scene(
    [joint("A", 0, 0), joint("B", 4000, 0), joint("C", 2000, 3000), support("sA", "pin"), support("sB", "roller-x"), load("P", 0, fy)],
    [member("ab", "A", "B", extra), member("ac", "A", "C", extra), member("bc", "B", "C", extra), mate("m1", "sA", "A"), mate("m2", "sB", "B"), mate("m3", "P", "C")],
  );
}

const E = 200e9, I = 8.33e-8;

describe("StructuralEngine", () => {
  it("triangular truss member forces match statics", () => {
    const eng = new StructuralEngine();
    eng.init(triangle());
    const s = eng.snapshot();
    const lac = Math.hypot(2000, 3000);
    const comp = 5000 / (3000 / lac);
    expect(s.connections.ac.values.force).toBeCloseTo(-comp, 0);
    expect(Math.abs(s.connections.ac.values.force / -comp - 1)).toBeLessThan(0.001);
    expect(Math.abs(s.connections.bc.values.force / -comp - 1)).toBeLessThan(0.001);
    expect(Math.abs(s.connections.ab.values.force / (5000 * 2 / 3) - 1)).toBeLessThan(0.001);
    expect(s.globals.stable).toBe(1);
    expect(s.globals.determinacy).toBe(0);
    expect(s.fault).toBe(false);
    expect(eng.readings([{ id: "f", kind: "force", conn: "ac" }, { id: "r", kind: "reaction", part: "A" }, { id: "d", kind: "displacement", part: "C" }]).r).toBeCloseTo(5000, 3);
  });

  it("reactions sum to applied loads", () => {
    const eng = new StructuralEngine();
    const sc = triangle();
    sc.parts.push(load("P2", 3000, 0));
    sc.connections.push(mate("m4", "P2", "C"));
    eng.init(sc);
    const s = eng.snapshot();
    const rx = s.parts.A.values.rx + s.parts.B.values.rx;
    const ry = s.parts.A.values.ry + s.parts.B.values.ry;
    expect(rx).toBeCloseTo(-3000, 4);
    expect(ry).toBeCloseTo(10000, 4);
    expect(s.globals.totalLoadN).toBeCloseTo(13000, 6);
  });

  it("cantilever tip deflection = PL^3/(3EI)", () => {
    const eng = new StructuralEngine();
    eng.init(scene(
      [joint("A", 0, 0), joint("B", 1000, 0), support("s", "fixed"), load("P", 0, -100)],
      [member("b", "A", "B", { pinned: false, I }), mate("m1", "s", "A"), mate("m2", "P", "B")],
    ));
    const s = eng.snapshot();
    const exp = 100 * 1 / (3 * E * I);
    expect(Math.abs(-s.parts.B.values.uy / exp - 1)).toBeLessThan(0.005);
    expect(s.parts.A.values.ry).toBeCloseTo(100, 6);
    expect(s.parts.A.values.rm).toBeCloseTo(100, 4);
    expect(s.connections.b.values.moment).toBeCloseTo(100, 4);
  });

  it("simply supported beam with UDL: midspan deflection 5wL^4/(384EI)", () => {
    const eng = new StructuralEngine();
    const w = 2000;
    eng.init(scene(
      [joint("A", 0, 0), joint("M", 1000, 0), joint("B", 2000, 0), support("s1", "pin"), support("s2", "roller-x")],
      [member("b1", "A", "M", { pinned: false, I, w }), member("b2", "M", "B", { pinned: false, I, w }), mate("m1", "s1", "A"), mate("m2", "s2", "B")],
    ));
    const s = eng.snapshot();
    const exp = 5 * w * 16 / (384 * E * I);
    expect(Math.abs(-s.parts.M.values.uy / exp - 1)).toBeLessThan(0.005);
    expect(s.parts.A.values.ry).toBeCloseTo(w * 2 / 2, 3);
    expect(s.connections.b1.values.moment).toBeCloseTo(w * 4 / 8, 1);
  });

  it("yielded member raises a fault event and snapshot.fault; reset clears events state", () => {
    const eng = new StructuralEngine();
    eng.init(triangle({}, -500000));
    const ev = eng.events();
    expect(ev.some((e) => e.severity === "fault" && e.cause === "ac:yield" && e.connId === "ac")).toBe(true);
    expect(eng.snapshot().fault).toBe(true);
    expect(eng.snapshot().connections.ac.status).toBe("fault");
    expect(eng.events()).toHaveLength(0);
    eng.apply({ type: "update_part", part: load("P", 0, -1000) });
    expect(eng.snapshot().fault).toBe(false);
    eng.apply({ type: "update_part", part: load("P", 0, -500000) });
    expect(eng.events().some((e) => e.cause === "ac:yield")).toBe(true);
    eng.reset();
    expect(eng.snapshot().t).toBe(0);
  });

  it("slender compression member buckles", () => {
    const eng = new StructuralEngine();
    eng.init(scene(
      [joint("A", 0, 0), joint("B", 2000, 0), support("s1", "pin"), support("s2", "roller-x"), load("P", -100000, 0)],
      [member("m", "A", "B"), mate("a", "s1", "A"), mate("b", "s2", "B"), mate("c", "P", "B")],
    ));
    const s = eng.snapshot();
    const pcr = Math.PI ** 2 * E * I / 4;
    expect(s.connections.m.values.force).toBeCloseTo(-100000, 2);
    expect(s.connections.m.values.buckling).toBeCloseTo(100000 / pcr, 3);
    expect(s.connections.m.values.utilization).toBeLessThan(1);
    expect(s.connections.m.status).toBe("fault");
    expect(s.fault).toBe(true);
    expect(eng.events().some((e) => e.cause === "m:buckle")).toBe(true);
  });

  it("unstable structures do not throw", () => {
    const eng = new StructuralEngine();
    eng.init(scene([joint("A", 0, 0), joint("B", 1000, 0), load("P", 0, -10)], [member("m", "A", "B")]));
    let s = eng.snapshot();
    expect(s.globals.stable).toBe(0);
    expect(s.notes).toContain("Structure is a mechanism (unstable)");
    expect(s.notes).toContain("No supports");
    eng.step(0.1);
    // square truss without diagonal: mechanism
    eng.init(scene(
      [joint("A", 0, 0), joint("B", 1000, 0), joint("C", 1000, 1000), joint("D", 0, 1000), support("s1", "pin"), support("s2", "pin"), load("P", 1000, 0)],
      [member("ab", "A", "B"), member("bc", "B", "C"), member("cd", "C", "D"), member("da", "D", "A"), mate("a", "s1", "A"), mate("b", "s2", "B"), mate("c", "P", "C")],
    ));
    s = eng.snapshot();
    expect(s.globals.stable).toBe(0);
    expect(s.notes).toContain("Structure is a mechanism (unstable)");
    expect(Number.isFinite(s.parts.C.values.ux)).toBe(true);
    expect(eng.events().some((e) => e.message.includes("mechanism"))).toBe(true);
  });

  it("notes: unconnected joint, empty scene; step advances t; apply re-solves", () => {
    const eng = new StructuralEngine();
    const sc = triangle();
    sc.parts.push(joint("Z", 5000, 5000, "J9"));
    eng.init(sc);
    expect(eng.snapshot().notes).toContain("Joint J9 is not connected");
    expect(eng.snapshot().globals.stable).toBe(1);
    eng.step(0.5);
    expect(eng.snapshot().t).toBeCloseTo(0.5);
    eng.apply({ type: "remove_conn", id: "m3" });
    expect(eng.snapshot().notes).toContain("No loads");
    expect(eng.snapshot().connections.ac.values.force).toBeCloseTo(0, 6);
    const e2 = new StructuralEngine();
    e2.init({ labType: "structural", parts: [], connections: [] });
    expect(e2.snapshot().notes).toContain("No supports");
  });
});
