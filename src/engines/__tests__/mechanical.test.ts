import { describe, expect, it } from "vitest";
import { MechanicalEngine } from "../mechanical";
import type { Connection, Params, Part, Scene } from "../../lab/types";

const part = (id: string, type: string, params: Params = {}, x = 0, y = 0, label?: string): Part =>
  ({ id, spec: type, type, pos: [x, y, 0], rot: 0, params, label });
const conn = (id: string, kind: Connection["kind"], a: string, ap: string, b: string, bp: string): Connection =>
  ({ id, kind, a: { part: a, pin: ap }, b: { part: b, pin: bp }, params: {} });
const shaft = (id: string, a: string, ap: string, b: string, bp: string) => conn(id, "shaft", a, ap, b, bp);
const mate = (id: string, a: string, b: string) => conn(id, "mate", a, "mesh", b, "mesh");
const scene = (parts: Part[], connections: Connection[]): Scene => ({ labType: "mechanical", parts, connections });

function run(e: MechanicalEngine, secs: number, dt = 0.01) {
  const n = Math.round(secs / dt);
  for (let i = 0; i < n; i++) e.step(dt);
}
const make = (s: Scene) => { const e = new MechanicalEngine(); e.init(s); return e; };
const BIG = 100; // generous torque rating

describe("MechanicalEngine", () => {
  it("14T gear driving a 10T gear speeds up and reverses", () => {
    const e = make(scene(
      [part("m", "motor", { speedRpm: 1200 }), part("g1", "gear", { teeth: 14, module: 2, maxTorque: BIG }, 0, 0),
        part("g2", "gear", { teeth: 10, module: 2, maxTorque: BIG }, 24, 0)],
      [shaft("s1", "m", "shaft", "g1", "shaft"), mate("c1", "g1", "g2")],
    ));
    expect(e.snapshot().parts.g2.values.rpm).toBe(0);
    run(e, 30);
    const s = e.snapshot();
    expect(s.fault).toBe(false);
    expect(s.parts.g1.values.rpm).toBeCloseTo(1200, 0);
    expect(s.parts.g2.values.rpm).toBeCloseTo(-1680, 0);
    expect(s.globals.outputRpm).toBeCloseTo(-1680, 0);
    expect(s.globals.inputRpm).toBeCloseTo(1200, 0);
    expect(s.globals.ratio).toBeCloseTo(10 / 14, 6);
    expect(s.parts.g2.values.pitchRadius).toBeCloseTo(0.01, 9);
    expect(e.readings([{ id: "r", kind: "rpm", part: "g2" }]).r).toBeCloseTo(-1680, 0);
    expect(s.notes).toEqual([]);
  });

  it("compound gear train multiplies ratios", () => {
    const e = make(scene(
      [part("m", "motor", { speedRpm: 1200 }),
        part("g1", "gear", { teeth: 12, module: 1, maxTorque: BIG }, 0, 0),
        part("g2", "gear", { teeth: 36, module: 1, maxTorque: BIG }, 24, 0),
        part("sh", "shaft", {}, 24, 0),
        part("g3", "gear", { teeth: 12, module: 1, maxTorque: BIG }, 24, 0),
        part("g4", "gear", { teeth: 48, module: 1, maxTorque: BIG }, 54, 0)],
      [shaft("s1", "m", "shaft", "g1", "shaft"), mate("c1", "g1", "g2"),
        shaft("s2", "g2", "shaft", "sh", "a"), shaft("s3", "sh", "b", "g3", "shaft"), mate("c2", "g3", "g4")],
    ));
    run(e, 30);
    const s = e.snapshot();
    expect(s.fault).toBe(false);
    expect(s.parts.g2.values.rpm).toBeCloseTo(-400, 0);
    expect(s.parts.sh.values.rpm).toBeCloseTo(-400, 0);
    expect(s.parts.g4.values.rpm).toBeCloseTo(100, 0);
    expect(s.globals.outputRpm).toBeCloseTo(100, 0);
    expect(s.globals.ratio).toBeCloseTo(12, 6);
  });

  it("multiplies torque by the inverse ratio and loses 2% per mesh", () => {
    const e = make(scene(
      [part("m", "motor", { speedRpm: 1200, stallTorque: 2 }),
        part("g1", "gear", { teeth: 10, module: 2, maxTorque: BIG }, 0, 0),
        part("g2", "gear", { teeth: 30, module: 2, maxTorque: BIG }, 40, 0),
        part("ld", "load-torque", { torque: 0.9 })],
      [shaft("s1", "m", "shaft", "g1", "shaft"), mate("c1", "g1", "g2"), shaft("s2", "g2", "shaft", "ld", "shaft")],
    ));
    run(e, 30);
    const s = e.snapshot();
    const tm = 0.9 / 3 / 0.98;
    expect(s.parts.m.values.torque).toBeCloseTo(tm, 6);
    expect(s.parts.g2.values.torque).toBeCloseTo(0.9, 6);
    expect(s.parts.g1.values.torque).toBeCloseTo(tm, 6);
    expect(s.parts.m.values.rpm).toBeCloseTo(1200 * (1 - tm / 2), 0);
    expect(s.parts.g2.values.rpm).toBeCloseTo(-1200 * (1 - tm / 2) / 3, 0);
    expect(s.parts.m.values.loadRatio).toBeCloseTo(tm / 2, 6);
    expect(s.globals.efficiency).toBeCloseTo(0.98, 3);
    expect(e.readings([{ id: "t", kind: "torque", part: "g2" }]).t).toBeCloseTo(0.9, 6);
  });

  it("belt drive keeps direction and scales by diameter (96%)", () => {
    const e = make(scene(
      [part("m", "motor", { speedRpm: 1200, stallTorque: 2 }),
        part("p1", "pulley", { diameter: 40 }, 0, 0), part("p2", "pulley", { diameter: 80 }, 100, 0),
        part("ld", "load-torque", { torque: 0.4 })],
      [shaft("s1", "m", "shaft", "p1", "shaft"), conn("b1", "belt", "p1", "belt", "p2", "belt"), shaft("s2", "p2", "shaft", "ld", "shaft")],
    ));
    run(e, 30);
    const s = e.snapshot();
    const tm = 0.4 * 0.5 / 0.96;
    expect(s.parts.m.values.torque).toBeCloseTo(tm, 6);
    expect(s.parts.p2.values.rpm).toBeCloseTo(0.5 * 1200 * (1 - tm / 2), 0);
    expect(s.parts.p2.values.rpm).toBeGreaterThan(0);
  });

  function overloaded(maxTorque: number, load: number) {
    return make(scene(
      [part("m", "motor", { speedRpm: 1000, stallTorque: 5 }), part("g1", "gear", { teeth: 20, module: 2, maxTorque: BIG }, 0, 0),
        part("g2", "gear", { teeth: 20, module: 2, maxTorque }, 40, 0, "Output gear"), part("ld", "load-torque", { torque: load })],
      [shaft("s1", "m", "shaft", "g1", "shaft"), mate("c1", "g1", "g2"), shaft("s2", "g2", "shaft", "ld", "shaft")],
    ));
  }

  it("overload warns at 80% and faults at 100%, once, halting the run", () => {
    const w = overloaded(1, 0.85);
    expect(w.snapshot().fault).toBe(false);
    expect(w.snapshot().parts.g2.status).toBe("warn");
    expect(w.events().some((ev) => ev.severity === "warn" && ev.partId === "g2")).toBe(true);

    const e = overloaded(0.1, 0.5);
    const s = e.snapshot();
    expect(s.fault).toBe(true);
    expect(s.parts.g2.status).toBe("fault");
    expect(s.parts.g2.values.loadRatio).toBeCloseTo(5, 6);
    const ev = e.events();
    const f = ev.filter((x) => x.severity === "fault");
    expect(f).toHaveLength(1);
    expect(f[0].cause).toBe("g2:overload");
    expect(f[0].partId).toBe("g2");
    expect(f[0].message).toContain("Output gear");
    expect(f[0].message).toContain("N·m");
    expect(f[0].limit).toBeCloseTo(0.1, 9);
    // once only, and no motion while faulted
    run(e, 1);
    expect(e.events()).toEqual([]);
    expect(e.snapshot().t).toBe(0);
    // removing the cause with apply clears the fault
    e.apply({ type: "update_part", part: part("g2", "gear", { teeth: 20, module: 2, maxTorque: BIG }, 40, 0) });
    expect(e.snapshot().fault).toBe(false);
    run(e, 1);
    expect(e.snapshot().t).toBeCloseTo(1, 6);
  });

  it("module mismatch is a fault", () => {
    const e = make(scene(
      [part("m", "motor"), part("g1", "gear", { teeth: 20, module: 1.5 }, 0, 0), part("g2", "gear", { teeth: 20, module: 2 }, 35, 0)],
      [shaft("s1", "m", "shaft", "g1", "shaft"), mate("c1", "g1", "g2")],
    ));
    const s = e.snapshot();
    expect(s.fault).toBe(true);
    expect(s.connections.c1.status).toBe("fault");
    const ev = e.events().find((x) => x.cause === "c1:module")!;
    expect(ev.severity).toBe("fault");
    expect(ev.connId).toBe("c1");
    expect(ev.message).toContain("module mismatch");
  });

  it("centre distance too close jams, too far does not engage", () => {
    const mk = (d: number) => make(scene(
      [part("m", "motor", { speedRpm: 1000 }), part("g1", "gear", { teeth: 20, module: 2, maxTorque: BIG }, 0, 0),
        part("g2", "gear", { teeth: 20, module: 2, maxTorque: BIG }, d, 0)],
      [shaft("s1", "m", "shaft", "g1", "shaft"), mate("c1", "g1", "g2")],
    ));
    const close = mk(30);
    expect(close.snapshot().fault).toBe(true);
    expect(close.snapshot().connections.c1.values.centreDistance).toBeCloseTo(0.03, 9);
    const ev = close.events().find((x) => x.cause === "c1:jam")!;
    expect(ev.message).toContain("too close");
    expect(ev.message).toContain("30.0 mm");
    run(close, 5);
    expect(close.snapshot().parts.g1.values.rpm).toBe(0);

    const far = mk(55);
    run(far, 10);
    const s = far.snapshot();
    expect(s.fault).toBe(false);
    expect(s.connections.c1.status).toBe("warn");
    expect(s.parts.g1.values.rpm).toBeGreaterThan(900);
    expect(s.parts.g2.values.rpm).toBe(0);
    expect(far.events().some((x) => x.cause === "c1:apart" && x.severity === "warn")).toBe(true);

    const ok = mk(41); // within 4%
    run(ok, 10);
    expect(ok.snapshot().connections.c1.status).toBe("ok");
    expect(ok.snapshot().parts.g2.values.rpm).toBeLessThan(-900);
  });

  it("motor slows down under load and stalls at stall torque", () => {
    const mk = (load: number) => make(scene(
      [part("m", "motor", { speedRpm: 1500, stallTorque: 2 }), part("ld", "load-torque", { torque: load })],
      [shaft("s1", "m", "shaft", "ld", "shaft")],
    ));
    const free = mk(0);
    run(free, 10);
    expect(free.snapshot().parts.m.values.rpm).toBeCloseTo(1500, 0);
    const loaded = mk(0.5);
    run(loaded, 10);
    const s = loaded.snapshot();
    expect(s.parts.m.values.rpm).toBeCloseTo(1125, 0);
    expect(s.parts.m.values.torque).toBeCloseTo(0.5, 6);
    expect(s.parts.ld.values.power).toBeCloseTo(0.5 * 1125 * 2 * Math.PI / 60, 1);
    // spin-up is gradual
    const g = mk(0);
    run(g, 0.02);
    const early = g.snapshot().parts.m.values.rpm;
    expect(early).toBeGreaterThan(0);
    expect(early).toBeLessThan(1500);

    const stalled = mk(2.5);
    const st = stalled.snapshot();
    expect(st.fault).toBe(true);
    expect(st.parts.m.status).toBe("fault");
    expect(stalled.events().some((x) => x.cause === "m:stall" && x.severity === "fault")).toBe(true);
  });

  it("viscous load is solved with the motor characteristic", () => {
    const e = make(scene(
      [part("m", "motor", { speedRpm: 1000, stallTorque: 2 }), part("ld", "load-torque", { torque: 0, viscous: 0.01 })],
      [shaft("s1", "m", "shaft", "ld", "shaft")],
    ));
    run(e, 20);
    const w0 = 1000 * 2 * Math.PI / 60;
    const T = 0.01 * w0 / (1 + 0.01 * w0 / 2);
    expect(e.snapshot().parts.m.values.torque).toBeCloseTo(T, 6);
    expect(e.snapshot().parts.m.values.rpm).toBeCloseTo(1000 * (1 - T / 2), 0);
  });

  it("crank-slider stroke is twice the crank radius", () => {
    const e = make(scene(
      [part("m", "motor", { speedRpm: 60, stallTorque: 5 }), part("cs", "crank-slider", { crankRadius: 20, rodLength: 80 })],
      [shaft("s1", "m", "shaft", "cs", "shaft")],
    ));
    run(e, 3, 0.002);
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < 1500; i++) {
      e.step(0.002);
      const x = e.snapshot().parts.cs.values.position;
      lo = Math.min(lo, x); hi = Math.max(hi, x);
    }
    expect(hi - lo).toBeCloseTo(0.04, 3);
    expect(hi).toBeCloseTo(0.1, 3);
    expect(lo).toBeCloseTo(0.06, 3);
    expect(e.snapshot().parts.cs.values.stroke).toBeCloseTo(0.04, 12);
    expect(e.readings([{ id: "p", kind: "position", part: "cs" }]).p).toBeGreaterThan(0.05);
    // stationary crank sits at top dead centre: r + L
    const still = make(scene([part("cs", "crank-slider", { crankRadius: 20, rodLength: 80 })], []));
    expect(still.snapshot().parts.cs.values.position).toBeCloseTo(0.1, 9);
  });

  function crossings(e: MechanicalEngine, secs: number, dt: number) {
    const ups: number[] = [];
    let prev = e.snapshot().parts.sm.values.x;
    let t = 0;
    for (let i = 0; i < secs / dt; i++) {
      e.step(dt); t += dt;
      const x = e.snapshot().parts.sm.values.x;
      if (prev < 0 && x >= 0) ups.push(t - dt + dt * (-prev) / (x - prev));
      prev = x;
    }
    return ups;
  }

  it("spring-mass period matches 2*pi*sqrt(m/k) and conserves energy undamped", () => {
    const e = make(scene([part("sm", "spring-mass", { mass: 1, stiffness: 100, damping: 0, x0: 0.05 })], []));
    const s0 = e.snapshot().parts.sm.values;
    expect(s0.x).toBeCloseTo(0.05, 12);
    expect(s0.energy).toBeCloseTo(0.5 * 100 * 0.05 * 0.05, 9);
    expect(s0.period).toBeCloseTo(2 * Math.PI / 10, 9);
    const ups = crossings(e, 5, 0.005);
    expect(ups.length).toBeGreaterThanOrEqual(6);
    const period = (ups[ups.length - 1] - ups[0]) / (ups.length - 1);
    expect(Math.abs(period / (2 * Math.PI * Math.sqrt(1 / 100)) - 1)).toBeLessThan(0.02);
    expect(Math.abs(e.snapshot().parts.sm.values.energy / s0.energy - 1)).toBeLessThan(0.02);
  });

  it("damped spring-mass decays", () => {
    const e = make(scene([part("sm", "spring-mass", { mass: 1, stiffness: 100, damping: 0.5, x0: 0.05 })], []));
    const e0 = e.snapshot().parts.sm.values.energy;
    let peak = 0;
    run(e, 10, 0.005);
    for (let i = 0; i < 130; i++) { e.step(0.005); peak = Math.max(peak, Math.abs(e.snapshot().parts.sm.values.x)); }
    // amplitude envelope exp(-c/(2m) t) ~ 0.082 at 10 s
    expect(peak).toBeLessThan(0.05 * 0.12);
    expect(peak).toBeGreaterThan(0.05 * 0.04);
    expect(e.snapshot().parts.sm.values.energy).toBeLessThan(e0 * 0.05);
    expect(e.readings([{ id: "x", kind: "position", part: "sm" }]).x).toBeCloseTo(e.snapshot().parts.sm.values.x, 12);
  });

  it("notes: no motor, unconnected parts, two motors", () => {
    const e = make(scene([part("g2", "gear", {}, 0, 0)], []));
    const notes = e.snapshot().notes;
    expect(notes).toContain("No motor");
    expect(notes).toContain("Gear g2 is not connected to anything");
    expect(make(scene([], [])).snapshot().notes).toContain("No motor");

    const two = make(scene(
      [part("m1", "motor"), part("m2", "motor")],
      [shaft("s", "m1", "shaft", "m2", "shaft")],
    ));
    expect(two.snapshot().notes).toContain("Two motors fight each other");
    expect(two.snapshot().notes).not.toContain("No motor");
  });

  it("instruments are ignored by the solver but probes resolve their target", () => {
    const e = make(scene(
      [part("m", "motor", { speedRpm: 600 }), part("ld", "load-torque", { torque: 0 }), part("tach", "tachometer", { target: "m" })],
      [shaft("s1", "m", "shaft", "ld", "shaft"), shaft("s2", "tach", "shaft", "m", "shaft")],
    ));
    run(e, 10);
    expect(e.readings([{ id: "a", kind: "rpm", part: "tach" }, { id: "b", kind: "rpm", part: "nope" }, { id: "c", kind: "voltage" }]))
      .toMatchObject({ a: expect.closeTo(600, 0) });
    const r = e.readings([{ id: "b", kind: "rpm", part: "nope" }, { id: "c", kind: "rpm" }]);
    expect(r.b).toBeNaN();
    expect(r.c).toBeNaN();
  });

  it("reset() returns to t=0 and clears faults; apply() edits the drivetrain", () => {
    const e = overloaded(0.1, 0.5);
    expect(e.snapshot().fault).toBe(true);
    e.reset();
    expect(e.snapshot().fault).toBe(true); // same scene, same cause
    expect(e.events().length).toBeGreaterThan(0); // re-announced after reset

    const m = make(scene(
      [part("m", "motor", { speedRpm: 1500, stallTorque: 2 }), part("g1", "gear", { teeth: 20, module: 2, maxTorque: BIG }, 0, 0)],
      [shaft("s1", "m", "shaft", "g1", "shaft")],
    ));
    run(m, 10);
    expect(m.snapshot().parts.g1.values.rpm).toBeCloseTo(1500, 0);
    const before = m.snapshot();
    m.apply({ type: "add_part", part: part("ld", "load-torque", { torque: 1 }) });
    m.apply({ type: "add_conn", conn: shaft("s2", "g1", "shaft", "ld", "shaft") });
    run(m, 10);
    expect(m.snapshot()).not.toBe(before);
    expect(m.snapshot().parts.g1.values.rpm).toBeCloseTo(750, 0);
    m.apply({ type: "remove_conn", id: "s2" });
    run(m, 10);
    expect(m.snapshot().parts.g1.values.rpm).toBeCloseTo(1500, 0);
    expect(m.snapshot().notes).toContain("Load-torque ld is not connected to anything");
    m.apply({ type: "remove_part", id: "g1" });
    expect(m.snapshot().parts.g1).toBeUndefined();

    m.reset();
    expect(m.snapshot().t).toBe(0);
    expect(m.snapshot().parts.m.values.rpm).toBe(0);
    expect(m.snapshot().parts.m.values.angle).toBe(0);
  });

  it("snapshot is cached between steps", () => {
    const e = make(scene([part("m", "motor")], []));
    const a = e.snapshot();
    expect(e.snapshot()).toBe(a);
    e.step(0.01);
    expect(e.snapshot()).not.toBe(a);
  });

  it("reverse and disabled motors", () => {
    const mk = (params: Params) => make(scene([part("m", "motor", { speedRpm: 600, ...params }), part("f", "flywheel", { inertia: 0.001 })],
      [shaft("s", "m", "shaft", "f", "shaft")]));
    const r = mk({ reverse: true });
    run(r, 10);
    expect(r.snapshot().parts.m.values.rpm).toBeCloseTo(-600, 0);
    expect(r.snapshot().parts.f.values.energy).toBeCloseTo(0.5 * 0.001 * (600 * 2 * Math.PI / 60) ** 2, 1);
    const d = mk({ enabled: false });
    run(d, 5);
    expect(d.snapshot().parts.m.values.rpm).toBe(0);
  });
});
