import { describe, it, expect } from "vitest";
import { ElectronicsEngine } from "../electronics";
import type { Connection, Params, Part, Scene } from "../../lab/types";

const part = (id: string, type: string, params: Params = {}, label?: string): Part => ({
  id, spec: type, type, pos: [0, 0, 0], rot: 0, params, label,
});
let wid = 0;
const w = (a: string, b: string): Connection => {
  const [pa, pina] = a.split("."), [pb, pinb] = b.split(".");
  return { id: `w${++wid}`, kind: "wire", a: { part: pa, pin: pina }, b: { part: pb, pin: pinb }, params: {} };
};
const scene = (parts: Part[], conns: Connection[]): Scene => ({ labType: "electronics", parts, connections: conns });
const make = (s: Scene) => { const e = new ElectronicsEngine(); e.init(s); return e; };
const V = (e: ElectronicsEngine, a: string, b: string) =>
  e.readings([{ id: "x", kind: "voltage", a: { part: a.split(".")[0], pin: a.split(".")[1] }, b: { part: b.split(".")[0], pin: b.split(".")[1] } }]).x;
const I = (e: ElectronicsEngine, part: string) => e.readings([{ id: "x", kind: "current", part }]).x;

describe("ElectronicsEngine", () => {
  it("solves a voltage divider", () => {
    const e = make(scene(
      [part("B", "battery", { voltage: 10, internalResistance: 0.001 }), part("R1", "resistor", { resistance: 1000 }), part("R2", "resistor", { resistance: 3000 })],
      [w("B.+", "R1.a"), w("R1.b", "R2.a"), w("R2.b", "B.-")],
    ));
    expect(V(e, "R1.b", "B.-")).toBeCloseTo(7.5, 2);
    expect(V(e, "R1.a", "R1.b")).toBeCloseTo(2.5, 2);
    expect(I(e, "R1")).toBeCloseTo(0.0025, 5);
    expect(e.snapshot().parts.R2.values.v).toBeCloseTo(7.5, 2);
    expect(e.snapshot().fault).toBe(false);
  });

  it("LED with series resistor carries about 21 mA", () => {
    const e = make(scene(
      [part("B", "battery", { voltage: 9 }), part("R1", "resistor", { resistance: 330 }), part("D1", "led", {}, "LED1")],
      [w("B.+", "R1.a"), w("R1.b", "D1.A"), w("D1.K", "B.-")],
    ));
    e.step(0.01);
    const s = e.snapshot();
    expect(s.parts.D1.values.i).toBeGreaterThan(0.019);
    expect(s.parts.D1.values.i).toBeLessThan(0.023);
    expect(s.parts.D1.values.v).toBeGreaterThan(1.95);
    expect(s.parts.D1.values.v).toBeLessThan(2.1);
    expect(s.parts.D1.values.lit).toBeGreaterThan(0.9);
    expect(s.fault).toBe(false);
    expect(s.notes).toEqual([]);
  });

  it("reverse LED does not conduct", () => {
    const e = make(scene(
      [part("B", "battery", { voltage: 9 }), part("R1", "resistor", { resistance: 330 }), part("D1", "led")],
      [w("B.+", "R1.a"), w("R1.b", "D1.K"), w("D1.A", "B.-")],
    ));
    const s = e.snapshot();
    expect(Math.abs(s.parts.D1.values.i)).toBeLessThan(1e-9);
    expect(s.parts.D1.values.lit).toBe(0);
    expect(s.fault).toBe(false);
  });

  it("burns an LED with no series resistor", () => {
    const e = make(scene(
      [part("B", "battery", { voltage: 9, internalResistance: 0.1 }), part("D1", "led", {}, "LED1")],
      [w("B.+", "D1.A"), w("D1.K", "B.-")],
    ));
    const s = e.snapshot();
    expect(s.fault).toBe(true);
    expect(s.parts.D1.status).toBe("fault");
    expect(Number.isFinite(s.parts.D1.values.i)).toBe(true);
    const ev = e.events();
    const f = ev.find((x) => x.cause === "D1:burned-out");
    expect(f).toBeTruthy();
    expect(f!.severity).toBe("fault");
    expect(f!.partId).toBe("D1");
    expect(f!.message).toContain("LED1");
    expect(f!.message).toMatch(/ A|mA|kA/);
    // battery was overloaded too (warn), but unloaded once the LED opened
    expect(ev.some((x) => x.partId === "B")).toBe(true);
    expect(s.parts.D1.values.i).toBe(0);
    const t0 = s.t;
    e.step(0.1);
    expect(e.snapshot().t).toBe(t0);
    expect(Object.values(e.snapshot().nodes!).every(Number.isFinite)).toBe(true);
  });

  it("faults a shorted battery", () => {
    const e = make(scene([part("B", "battery", { voltage: 9, internalResistance: 0.1, maxCurrentA: 5 })], [w("B.+", "B.-")]));
    e.step(0.01);
    const s = e.snapshot();
    expect(s.fault).toBe(true);
    expect(s.parts.B.status).toBe("fault");
    const ev = e.events().find((x) => x.cause === "B:short-circuit");
    expect(ev).toBeTruthy();
    expect(ev!.severity).toBe("fault");
  });

  it("warns once when a part crosses warn, then faults on escalation", () => {
    const e = make(scene(
      [part("B", "battery", { voltage: 9, internalResistance: 0.001 }), part("R1", "resistor", { resistance: 100, ratedPowerW: 0.25 }, "R1")],
      [w("B.+", "R1.a"), w("R1.b", "B.-")],
    ));
    // P = 0.81 W > 2x 0.25 -> heats up and fails after a fraction of a second (thermal average, tau 0.25 s)
    expect(e.snapshot().parts.R1.status).not.toBe("fault");
    e.step(1);
    expect(e.snapshot().parts.R1.status).toBe("fault");
    const e1 = e.events().filter((x) => x.partId === "R1");
    expect(e1.map((x) => x.severity)).toEqual(["warn", "fault"]);
    const e2 = make(scene(
      [part("B", "battery", { voltage: 9, internalResistance: 0.001 }), part("R1", "resistor", { resistance: 200, ratedPowerW: 0.25 })],
      [w("B.+", "R1.a"), w("R1.b", "B.-")],
    ));
    // P = 0.405 W: warn only once it has heated past the rating
    e2.step(1);
    expect(e2.snapshot().parts.R1.status).toBe("warn");
    e2.step(0.01); e2.step(0.01);
    const evs = e2.events().filter((x) => x.partId === "R1");
    expect(evs.length).toBe(1);
    expect(evs[0].severity).toBe("warn");
    expect(e2.snapshot().fault).toBe(false);
  });

  it("charges an RC circuit on the exponential curve", () => {
    const e = make(scene(
      [part("B", "battery", { voltage: 9, internalResistance: 1e-4, maxCurrentA: 100 }), part("R1", "resistor", { resistance: 1000 }), part("C1", "capacitor", { capacitance: 1e-4 })],
      [w("B.+", "R1.a"), w("R1.b", "C1.a"), w("C1.b", "B.-")],
    ));
    for (const target of [0.05, 0.1, 0.2, 0.3]) {
      while (e.snapshot().t < target - 1e-9) e.step(0.01);
      const expected = 9 * (1 - Math.exp(-e.snapshot().t / 0.1));
      expect(Math.abs(e.snapshot().parts.C1.values.v - expected) / expected).toBeLessThan(0.02);
    }
    expect(e.snapshot().parts.C1.values.energy).toBeGreaterThan(0);
  });

  it("faults an electrolytic capacitor connected backwards", () => {
    const e = make(scene(
      [part("B", "battery", { voltage: 9 }), part("R1", "resistor", { resistance: 100 }), part("C1", "electrolytic", { capacitance: 1e-4 }, "C1")],
      [w("B.+", "R1.a"), w("R1.b", "C1.-"), w("C1.+", "B.-")],
    ));
    e.step(0.05);
    const s = e.snapshot();
    expect(s.fault).toBe(true);
    expect(s.parts.C1.status).toBe("fault");
    expect(e.events().some((x) => x.cause === "C1:reverse-polarity")).toBe(true);
  });

  it("does not fault a correctly connected electrolytic", () => {
    const e = make(scene(
      [part("B", "battery", { voltage: 9 }), part("R1", "resistor", { resistance: 100 }), part("C1", "electrolytic", { capacitance: 1e-4, maxVoltage: 16 })],
      [w("B.+", "R1.a"), w("R1.b", "C1.+"), w("C1.-", "B.-")],
    ));
    e.step(0.1);
    expect(e.snapshot().fault).toBe(false);
  });

  it("switch open blocks, closed conducts, and apply re-solves", () => {
    const e = make(scene(
      [part("B", "battery", { voltage: 9 }), part("S1", "switch", { closed: false }), part("R1", "resistor", { resistance: 900 })],
      [w("B.+", "S1.a"), w("S1.b", "R1.a"), w("R1.b", "B.-")],
    ));
    expect(Math.abs(I(e, "R1"))).toBeLessThan(1e-9);
    expect(e.snapshot().parts.S1.values.closed).toBe(0);
    const sw = part("S1", "switch", { closed: true });
    e.apply({ type: "update_part", part: sw });
    expect(I(e, "R1")).toBeCloseTo(0.01, 3);
    expect(e.snapshot().parts.S1.values.closed).toBe(1);
    expect(e.snapshot().parts.S1.values.i).toBeCloseTo(0.01, 3);
  });

  it("potentiometer wiper divides the voltage", () => {
    for (const wiper of [0.25, 0.5, 0.9]) {
      const e = make(scene(
        [part("B", "battery", { voltage: 10, internalResistance: 0.001 }), part("P1", "potentiometer", { resistance: 10000, wiper })],
        [w("B.+", "P1.a"), w("P1.b", "B.-")],
      ));
      expect(V(e, "P1.w", "P1.b")).toBeCloseTo(10 * (1 - wiper), 2);
      expect(e.snapshot().parts.P1.values.v_aw).toBeCloseTo(10 * wiper, 2);
    }
  });

  it("reset restores t=0, clears faults and capacitor state", () => {
    const e = make(scene(
      [part("B", "battery", { voltage: 9, internalResistance: 0.1 }), part("D1", "led")],
      [w("B.+", "D1.A"), w("D1.K", "B.-")],
    ));
    expect(e.snapshot().fault).toBe(true);
    e.reset();
    // fault is re-detected from the same scene, but state restarts at t=0 with events re-emitted
    expect(e.snapshot().t).toBe(0);

    const rc = make(scene(
      [part("B", "battery", { voltage: 9, internalResistance: 1e-4 }), part("R1", "resistor", { resistance: 1000 }), part("C1", "capacitor", { capacitance: 1e-4 })],
      [w("B.+", "R1.a"), w("R1.b", "C1.a"), w("C1.b", "B.-")],
    ));
    rc.step(0.3);
    expect(rc.snapshot().parts.C1.values.v).toBeGreaterThan(8);
    rc.reset();
    expect(rc.snapshot().t).toBe(0);
    expect(rc.snapshot().parts.C1.values.v).toBeLessThan(0.1);
    rc.step(0.1);
    expect(rc.snapshot().parts.C1.values.v).toBeCloseTo(9 * (1 - Math.exp(-1)), 0);
  });

  it("fault clears on reset after the cause is removed", () => {
    const e = make(scene(
      [part("B", "battery", { voltage: 9 }), part("D1", "led")],
      [w("B.+", "D1.A"), w("D1.K", "B.-")],
    ));
    expect(e.snapshot().fault).toBe(true);
    e.apply({ type: "remove_part", id: "D1" });
    e.reset();
    expect(e.snapshot().fault).toBe(false);
  });

  it("apply(remove_part) drops the part and its wires", () => {
    const e = make(scene(
      [part("B", "battery", { voltage: 9, internalResistance: 0.001 }), part("R1", "resistor", { resistance: 1000 }), part("R2", "resistor", { resistance: 1000 })],
      [w("B.+", "R1.a"), w("R1.b", "R2.a"), w("R2.b", "B.-")],
    ));
    expect(I(e, "R1")).toBeCloseTo(0.0045, 5);
    e.apply({ type: "remove_part", id: "R2" });
    expect(e.snapshot().parts.R2).toBeUndefined();
    expect(Math.abs(I(e, "R1"))).toBeLessThan(1e-9);
    expect(Number.isNaN(I(e, "R2"))).toBe(true);
    expect(e.snapshot().notes.some((n) => n.includes("R1.b"))).toBe(true);
  });

  it("reports floating pins and missing source/ground in notes", () => {
    const e = make(scene([part("R1", "resistor", {}, "R1"), part("R2", "resistor")], [w("R1.b", "R2.a")]));
    const n = e.snapshot().notes;
    expect(n).toContain("Floating pin on R1.a");
    expect(n).toContain("Floating pin on R2.b");
    expect(n).toContain("Circuit has no source");
    expect(n).toContain("No ground reference");
    expect(n.some((x) => x.includes("R1.b"))).toBe(false);
  });

  it("function generator through a resistor gives the peak current", () => {
    const e = make(scene(
      [part("G1", "function-gen", { waveform: "sine", amplitude: 5, frequency: 1000, outputResistance: 50 }), part("R1", "resistor", { resistance: 950 }), part("GND", "ground")],
      [w("G1.+", "R1.a"), w("R1.b", "G1.-"), w("G1.-", "GND.g")],
    ));
    let peak = 0;
    for (let k = 0; k < 80; k++) { e.step(0.00005); peak = Math.max(peak, Math.abs(I(e, "R1"))); }
    expect(peak).toBeGreaterThan(0.0049);
    expect(peak).toBeLessThan(0.00501);
    // square wave: after a quarter period the output is at +amplitude
    const sq = make(scene(
      [part("G1", "function-gen", { waveform: "square", amplitude: 5, frequency: 1000, outputResistance: 50 }), part("R1", "resistor", { resistance: 950 })],
      [w("G1.+", "R1.a"), w("R1.b", "G1.-")],
    ));
    sq.step(0.00025);
    expect(I(sq, "R1")).toBeCloseTo(0.005, 4);
    sq.step(0.0005);
    expect(I(sq, "R1")).toBeCloseTo(-0.005, 4);
    // triangle peaks at a quarter period
    const tr = make(scene(
      [part("G1", "function-gen", { waveform: "triangle", amplitude: 5, frequency: 1000, outputResistance: 50 }), part("R1", "resistor", { resistance: 950 })],
      [w("G1.+", "R1.a"), w("R1.b", "G1.-")],
    ));
    tr.step(0.00025);
    expect(I(tr, "R1")).toBeCloseTo(0.005, 4);
    expect(tr.snapshot().fault).toBe(false);
  });

  it("probes: voltage, current, resistance, instruments ignored", () => {
    const e = make(scene(
      [part("B", "battery", { voltage: 12, internalResistance: 0.001 }), part("R1", "resistor", { resistance: 1000 }), part("R2", "resistor", { resistance: 2000 }), part("M1", "multimeter")],
      [w("B.+", "R1.a"), w("R1.b", "R2.a"), w("R2.b", "B.-"), w("M1.V", "R1.a"), w("M1.COM", "R2.a")],
    ));
    const r = e.readings([
      { id: "v", kind: "voltage", a: { part: "R1", pin: "a" }, b: { part: "R2", pin: "a" } },
      { id: "i", kind: "current", part: "R2" },
      { id: "rs", kind: "resistance", a: { part: "R1", pin: "a" }, b: { part: "R2", pin: "b" } },
      { id: "rp", kind: "resistance", a: { part: "R1", pin: "b" }, b: { part: "R2", pin: "b" } },
      { id: "bad", kind: "voltage", a: { part: "M1", pin: "V" }, b: { part: "R2", pin: "a" } },
      { id: "none", kind: "current", part: "nope" },
    ]);
    expect(r.v).toBeCloseTo(4, 2);
    expect(r.i).toBeCloseTo(0.004, 5);
    // With sources zeroed the battery's 1 mohm internal resistance bridges its own terminals,
    // so a+ to b- reads about 1 mohm, and R1.b to R2.b reads R2 in parallel with (R1 + 1 mohm).
    expect(r.rs).toBeLessThan(0.01);
    expect(r.rp).toBeGreaterThan(666);
    expect(r.rp).toBeLessThan(667.5);
    expect(Number.isNaN(r.bad)).toBe(true);
    expect(Number.isNaN(r.none)).toBe(true);
    // the multimeter wires did not load the circuit
    expect(e.snapshot().globals.supplyV).toBe(12);
    expect(e.snapshot().globals.totalCurrentA).toBeCloseTo(0.004, 5);
  });

  it("zener regulates and inductor ramps without errors", () => {
    const z = make(scene(
      [part("B", "battery", { voltage: 12, internalResistance: 0.01 }), part("R1", "resistor", { resistance: 470 }), part("Z1", "zener", { zenerVoltage: 5.1 })],
      [w("B.+", "R1.a"), w("R1.b", "Z1.K"), w("Z1.A", "B.-")],
    ));
    const vz = V(z, "Z1.K", "Z1.A");
    expect(vz).toBeGreaterThan(5.0);
    expect(vz).toBeLessThan(5.5);
    const l = make(scene(
      [part("B", "battery", { voltage: 5, internalResistance: 0.01 }), part("R1", "resistor", { resistance: 10, ratedPowerW: 10 }), part("L1", "inductor", { inductance: 0.01, dcr: 0.1, ratedCurrentA: 1 })],
      [w("B.+", "R1.a"), w("R1.b", "L1.a"), w("L1.b", "B.-")],
    ));
    for (let k = 0; k < 20; k++) l.step(0.001);
    // tau = L/R = ~1 ms, so settled at ~ 5/10.1 A
    expect(l.snapshot().parts.L1.values.i).toBeCloseTo(5 / 10.11, 2);
    expect(l.snapshot().fault).toBe(false);
  });
});
