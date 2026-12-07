/**
 * Mechanical engine: drivetrain graph solver plus small dynamics (see docs/MODELS.md).
 *
 * - Rigidly coupled parts (`shaft` connections) form a "group" that turns as one body.
 * - Groups are linked by `mate` (meshed gears, ratio -z1/z2, 98 %) and `belt` (pulleys, ratio d1/d2, 96 %) edges.
 * - Each motor drives a tree (BFS). Load torques are reflected back to the motor, the linear motor
 *   characteristic gives the steady speed, and the actual speed follows with a first-order lag.
 * - crank-slider kinematics and spring-mass dynamics are integrated/evaluated each step.
 * Structure (graph, steady torques, faults) is solved on init/apply/reset; step() only advances dynamics.
 * Faults halt the run (step() is a no-op) until reset() or an apply() that removes the cause.
 */
import type {
  Connection, Engine, EngineEvent, ItemState, LabType, Part, PartStatus, ProbeRequest, Scene,
  SceneChange, Severity, Snapshot,
} from "../lab/types";

const RPM = 60 / (2 * Math.PI);
const TAU = 2 * Math.PI;
const MESH_EFF = 0.98;
const BELT_EFF = 0.96;
const WARN_RATIO = 0.8;
const INSTRUMENTS = new Set(["tachometer", "torque-meter", "force-gauge"]);
const SPRING_SUBSTEP = 1e-3;

const num = (v: unknown, d: number): number => (typeof v === "number" && isFinite(v) ? v : d);
const nm = (p: Part | undefined, fallback: string) => (p && p.label ? p.label : fallback);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const f = (v: number, d = 2) => v.toFixed(d);
const rank: Record<PartStatus, number> = { ok: 0, warn: 1, fault: 2 };

interface Active { severity: Severity; message: string; partId?: string; connId?: string; value?: number; limit?: number; unit?: string }

interface Edge {
  conn: Connection; kind: "mate" | "belt"; ga: number; gb: number; ratio: number; eff: number;
  status: PartStatus; jam: boolean; transmits: boolean; dist: number; ideal: number;
  used: boolean; child: number; tChild: number; tParent: number;
}

interface Group {
  parts: string[]; tree: number; k: number; eta: number; depth: number;
  parentEdge: number; parentGroup: number; ratioP: number; effP: number;
  tc: number; cv: number; J: number; T: number; omegaSS: number;
}

interface Tree {
  motorId: string; root: number; order: number[]; sign: number; w0: number; S: number;
  wss: number; T: number; tau: number; stalled: boolean; jam: boolean; enabled: boolean; Tc: number;
}

interface PartRec { p: Part; g: number; status: PartStatus; torque: number; loadRatio: number }

interface Model {
  groups: Group[]; edges: Edge[]; trees: Tree[]; parts: PartRec[];
  partById: Map<string, Part>; recById: Map<string, PartRec>; edgeByConn: Map<string, Edge>;
  springs: Part[]; notes: string[];
  outGroup: number; ratio: number; efficiency: number;
}

export class MechanicalEngine implements Engine {
  readonly labType: LabType = "mechanical";
  private scene: Scene = { labType: "mechanical", parts: [], connections: [] };
  private t = 0;
  private cache: Snapshot | null = null;
  private dirty = true;
  private pending: EngineEvent[] = [];
  private emitted = new Set<string>();
  private faultFlag = false;
  private model: Model | null = null;
  private motorState = new Map<string, { w: number; th: number }>();
  private springState = new Map<string, { x: number; v: number }>();

  init(scene: Scene): void {
    this.scene = JSON.parse(JSON.stringify(scene));
    this.reset();
  }

  reset(): void {
    this.t = 0;
    this.emitted.clear();
    this.pending = [];
    this.motorState.clear();
    this.springState.clear();
    this.solve();
  }

  apply(change: SceneChange): void {
    const s = this.scene;
    const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));
    switch (change.type) {
      case "add_part": s.parts = s.parts.filter((p) => p.id !== change.part.id).concat([clone(change.part)]); break;
      case "update_part": s.parts = s.parts.map((p) => (p.id === change.part.id ? clone(change.part) : p)); break;
      case "remove_part":
        s.parts = s.parts.filter((p) => p.id !== change.id);
        s.connections = s.connections.filter((c) => c.a.part !== change.id && c.b.part !== change.id);
        break;
      case "add_conn": s.connections = s.connections.filter((c) => c.id !== change.conn.id).concat([clone(change.conn)]); break;
      case "update_conn": s.connections = s.connections.map((c) => (c.id === change.conn.id ? clone(change.conn) : c)); break;
      case "remove_conn": s.connections = s.connections.filter((c) => c.id !== change.id); break;
    }
    this.solve();
  }

  events(): EngineEvent[] {
    const e = this.pending;
    this.pending = [];
    return e;
  }

  step(dt: number): void {
    if (!(dt > 0) || this.faultFlag || !this.model) return;
    const m = this.model;
    this.t += dt;
    for (const tr of m.trees) {
      const st = this.motorState.get(tr.motorId);
      if (!st) continue;
      const target = tr.sign * tr.wss;
      const decay = Math.exp(-dt / tr.tau);
      st.th += target * dt + (st.w - target) * tr.tau * (1 - decay);
      st.w = target + (st.w - target) * decay;
    }
    for (const p of m.springs) {
      const st = this.springState.get(p.id);
      if (!st) continue;
      const mass = Math.max(1e-9, num(p.params.mass, 1));
      const k = num(p.params.stiffness, 100);
      const c = num(p.params.damping, 0.5);
      const n = Math.min(100000, Math.max(1, Math.ceil(dt / SPRING_SUBSTEP - 1e-9)));
      const h = dt / n;
      for (let i = 0; i < n; i++) {
        st.v += ((-k * st.x - c * st.v) / mass) * h;
        st.x += st.v * h;
      }
    }
    this.dirty = true;
  }

  snapshot(): Snapshot {
    if (!this.model) this.solve();
    if (this.dirty || !this.cache) {
      this.cache = this.build();
      this.dirty = false;
    }
    return this.cache;
  }

  readings(requests: ProbeRequest[]): Record<string, number> {
    const snap = this.snapshot();
    const m = this.model!;
    const out: Record<string, number> = {};
    for (const r of requests) {
      let v = NaN;
      let id = r.part;
      const p = id ? m.partById.get(id) : undefined;
      if (p && INSTRUMENTS.has(p.type) && typeof p.params.target === "string") id = p.params.target;
      const vals = id ? snap.parts[id]?.values : undefined;
      if (vals) {
        if (r.kind === "rpm") v = vals.rpm ?? NaN;
        else if (r.kind === "torque") v = vals.torque ?? NaN;
        else if (r.kind === "position") v = vals.position ?? vals.x ?? NaN;
      }
      out[r.id] = v;
    }
    return out;
  }

  /* ---------------------------------------------------------------- */
  /* Structure solve                                                    */
  /* ---------------------------------------------------------------- */

  private solve(): void {
    const scene = this.scene;
    const partById = new Map<string, Part>();
    for (const p of scene.parts) partById.set(p.id, p);
    const label = (id: string) => nm(partById.get(id), id);
    const tname = (id: string) => { const p = partById.get(id); return `${cap(p ? p.type : "part")} ${label(id)}`; };

    // rigid groups (union-find over shaft connections)
    const uf = new Map<string, string>();
    const find = (x: string): string => { let r = x; while (uf.get(r) !== r) r = uf.get(r)!; uf.set(x, r); return r; };
    const rotating = (p: Part) => !INSTRUMENTS.has(p.type) && p.type !== "spring-mass";
    for (const p of scene.parts) uf.set(p.id, p.id);
    const touches = new Set<string>();
    for (const c of scene.connections) {
      const pa = partById.get(c.a.part), pb = partById.get(c.b.part);
      if (!pa || !pb || INSTRUMENTS.has(pa.type) || INSTRUMENTS.has(pb.type)) continue;
      touches.add(pa.id); touches.add(pb.id);
      if (c.kind === "shaft") uf.set(find(pa.id), find(pb.id));
    }
    const groups: Group[] = [];
    const gIndex = new Map<string, number>();
    const groupOf = new Map<string, number>();
    for (const p of scene.parts) {
      if (!rotating(p)) continue;
      const r = find(p.id);
      let g = gIndex.get(r);
      if (g === undefined) {
        g = groups.length; gIndex.set(r, g);
        groups.push({ parts: [], tree: -1, k: 0, eta: 1, depth: 0, parentEdge: -1, parentGroup: -1, ratioP: 1, effP: 1, tc: 0, cv: 0, J: 0, T: 0, omegaSS: 0 });
      }
      groups[g].parts.push(p.id);
      groupOf.set(p.id, g);
    }

    // own loads and inertia per group
    for (const p of scene.parts) {
      const g = groupOf.get(p.id);
      if (g === undefined) continue;
      const G = groups[g];
      switch (p.type) {
        case "load-torque": G.tc += Math.max(0, num(p.params.torque, 0.5)); G.cv += Math.max(0, num(p.params.viscous, 0)); break;
        case "bearing": G.tc += Math.max(0, num(p.params.frictionTorque, 0.01)); break;
        case "flywheel": G.J += Math.max(0, num(p.params.inertia, 0.01)); break;
        case "gear": case "shaft": case "pulley": case "motor": G.J += Math.max(0, num(p.params.inertia, 1e-5)); break;
      }
    }

    // mesh/belt edges and geometry checks
    const active = new Map<string, Active>();
    const status = new Map<string, PartStatus>();
    const bump = (id: string, s: PartStatus) => { if (rank[s] > rank[status.get(id) ?? "ok"]) status.set(id, s); };
    const edges: Edge[] = [];
    for (const c of scene.connections) {
      if (c.kind !== "mate" && c.kind !== "belt") continue;
      const pa = partById.get(c.a.part), pb = partById.get(c.b.part);
      if (!pa || !pb) continue;
      const ga = groupOf.get(pa.id), gb = groupOf.get(pb.id);
      if (ga === undefined || gb === undefined || ga === gb) continue;
      if (c.kind === "mate") {
        if (pa.type !== "gear" || pb.type !== "gear") continue;
        const za = Math.max(1, num(pa.params.teeth, 20)), zb = Math.max(1, num(pb.params.teeth, 20));
        const ma = num(pa.params.module, 1.5), mb = num(pb.params.module, 1.5);
        const dist = Math.hypot(pb.pos[0] - pa.pos[0], pb.pos[1] - pa.pos[1]);
        const ideal = (za + zb) * ma / 2;
        const e: Edge = { conn: c, kind: "mate", ga, gb, ratio: -za / zb, eff: MESH_EFF, status: "ok", jam: false, transmits: true,
          dist: dist / 1000, ideal: ideal / 1000, used: false, child: -1, tChild: 0, tParent: 0 };
        const pair = `${label(pa.id)}-${label(pb.id)}`;
        if (Math.abs(ma - mb) > 1e-6 * Math.max(ma, mb, 1)) {
          e.status = "fault"; e.jam = true;
          active.set(`${c.id}:module`, { severity: "fault", connId: c.id, partId: pa.id, value: mb, limit: ma, unit: "mm",
            message: `Teeth jam: module mismatch (${label(pa.id)} m = ${f(ma, 2)} mm, ${label(pb.id)} m = ${f(mb, 2)} mm). Meshing gears need the same module` });
        } else if (dist < 0.96 * ideal) {
          e.status = "fault"; e.jam = true;
          active.set(`${c.id}:jam`, { severity: "fault", connId: c.id, partId: pa.id, value: dist, limit: ideal, unit: "mm",
            message: `Teeth jam: gears too close (${pair} centre distance ${f(dist, 1)} mm, ideal ${f(ideal, 1)} mm)` });
        } else if (dist > 1.04 * ideal) {
          e.status = "warn"; e.transmits = false;
          active.set(`${c.id}:apart`, { severity: "warn", connId: c.id, partId: pa.id, value: dist, limit: ideal, unit: "mm",
            message: `Gears not engaging: ${pair} centre distance ${f(dist, 1)} mm, ideal ${f(ideal, 1)} mm. No power is transmitted across this mesh` });
        }
        if (e.status !== "ok") { bump(pa.id, e.status); bump(pb.id, e.status); }
        edges.push(e);
      } else {
        if (pa.type !== "pulley" || pb.type !== "pulley") continue;
        const da = Math.max(1e-6, num(pa.params.diameter, 60)), db = Math.max(1e-6, num(pb.params.diameter, 60));
        edges.push({ conn: c, kind: "belt", ga, gb, ratio: da / db, eff: BELT_EFF, status: "ok", jam: false, transmits: true,
          dist: 0, ideal: 0, used: false, child: -1, tChild: 0, tParent: 0 });
      }
    }
    const adj: { e: number; other: number; ratio: number; eff: number }[][] = groups.map(() => []);
    edges.forEach((e, i) => {
      if (!e.transmits) return;
      adj[e.ga].push({ e: i, other: e.gb, ratio: e.ratio, eff: e.eff });
      adj[e.gb].push({ e: i, other: e.ga, ratio: 1 / e.ratio, eff: e.eff });
    });

    // trees from motors
    const trees: Tree[] = [];
    const motors = scene.parts.filter((p) => p.type === "motor");
    const fighting: Part[] = [];
    for (const mp of motors) {
      const g0 = groupOf.get(mp.id)!;
      if (groups[g0].tree >= 0) { fighting.push(mp); continue; }
      const ti = trees.length;
      const S = num(mp.params.stallTorque, 2);
      const w0 = num(mp.params.speedRpm, 1500) / RPM;
      const tr: Tree = { motorId: mp.id, root: g0, order: [g0], sign: mp.params.reverse === true ? -1 : 1, w0, S,
        wss: 0, T: 0, tau: 0.05, stalled: false, jam: false, enabled: mp.params.enabled !== false, Tc: 0 };
      trees.push(tr);
      const root = groups[g0];
      root.tree = ti; root.k = 1; root.eta = 1; root.depth = 0;
      for (let qi = 0; qi < tr.order.length; qi++) {
        const cur = tr.order[qi];
        for (const a of adj[cur]) {
          const o = groups[a.other];
          if (o.tree === ti) continue;
          if (o.tree >= 0) { if (!fighting.includes(mp)) fighting.push(mp); continue; }
          o.tree = ti; o.k = groups[cur].k * a.ratio; o.eta = groups[cur].eta * a.eff; o.depth = groups[cur].depth + 1;
          o.parentEdge = a.e; o.parentGroup = cur; o.ratioP = a.ratio; o.effP = a.eff;
          edges[a.e].used = true; edges[a.e].child = a.other;
          if (edges[a.e].jam) tr.jam = true;
          tr.order.push(a.other);
        }
      }
    }

    // steady state per tree
    const partRecs: PartRec[] = [];
    const recById = new Map<string, PartRec>();
    for (const tr of trees) {
      let Tc = 0, Cv = 0, J = 0;
      for (const gi of tr.order) {
        const G = groups[gi];
        Tc += G.tc * Math.abs(G.k) / G.eta;
        Cv += G.cv * G.k * G.k / G.eta;
        J += G.J * G.k * G.k;
      }
      tr.Tc = Tc;
      let scale = 1;
      if (!tr.enabled) { tr.wss = 0; scale = 0; }
      else if (tr.jam) { tr.wss = 0; }
      else if (Tc >= tr.S) { tr.stalled = true; tr.wss = 0; scale = Tc > 0 ? tr.S / Tc : 1; }
      else {
        const Tm = (Tc + Cv * tr.w0) / (1 + Cv * tr.w0 / tr.S);
        tr.wss = tr.w0 * (1 - Tm / tr.S);
      }
      const slope = (tr.S > 0 && tr.w0 > 0 ? tr.S / tr.w0 : 0) + Cv;
      tr.tau = slope > 1e-12 ? Math.min(5, Math.max(0.05, J / slope)) : 5;
      for (const gi of tr.order) groups[gi].omegaSS = Math.abs(groups[gi].k) * tr.wss;
      // bottom-up torque in each group's own frame
      for (const gi of tr.order) groups[gi].T = groups[gi].tc + groups[gi].cv * groups[gi].omegaSS;
      for (let i = tr.order.length - 1; i > 0; i--) {
        const G = groups[tr.order[i]];
        const e = edges[G.parentEdge];
        e.tChild = G.T * scale;
        e.tParent = G.T * Math.abs(G.ratioP) / G.effP * scale;
        groups[G.parentGroup].T += G.T * Math.abs(G.ratioP) / G.effP;
      }
      for (const gi of tr.order) groups[gi].T *= scale;
      tr.T = tr.jam ? tr.S : groups[tr.root].T;
      const st = this.motorState.get(tr.motorId);
      if (st && (tr.stalled || tr.jam)) st.w = 0;
    }

    // port torques for gears/pulleys on used edges
    const portTq = new Map<string, number>();
    for (const e of edges) {
      if (!e.used) continue;
      for (const end of [e.conn.a.part, e.conn.b.part]) {
        const v = groupOf.get(end) === e.child ? e.tChild : e.tParent;
        portTq.set(end, Math.max(portTq.get(end) ?? 0, v));
      }
    }

    // per-part records and rating checks
    for (const p of scene.parts) {
      const g = groupOf.get(p.id) ?? -1;
      const rec: PartRec = { p, g, status: "ok", torque: 0, loadRatio: 0 };
      const G = g >= 0 ? groups[g] : undefined;
      const driven = !!G && G.tree >= 0;
      if (driven && G) {
        const tr = trees[G.tree];
        const scale = !tr.enabled ? 0 : tr.stalled ? (tr.Tc > 0 ? tr.S / tr.Tc : 1) : 1;
        switch (p.type) {
          case "motor": rec.torque = tr.root === g && tr.motorId === p.id ? tr.T : 0; rec.loadRatio = tr.S > 0 ? rec.torque / tr.S : 0; break;
          case "gear": case "pulley": rec.torque = portTq.get(p.id) ?? G.T; break;
          case "load-torque": rec.torque = (Math.max(0, num(p.params.torque, 0.5)) + Math.max(0, num(p.params.viscous, 0)) * G.omegaSS) * scale; break;
          case "bearing": rec.torque = Math.max(0, num(p.params.frictionTorque, 0.01)) * scale; break;
          default: rec.torque = G.T;
        }
      }
      if (p.type === "gear" || p.type === "shaft") {
        const z = Math.max(1, num(p.params.teeth, 20)), mod = num(p.params.module, 1.5), fw = num(p.params.faceWidth, 10);
        const dflt = p.type === "gear" ? 0.0005 * mod * mod * fw * z / 10 : 50;
        const rated = num(p.params.maxTorque, dflt);
        const limit = rated > 0 ? rated : dflt;
        rec.loadRatio = Math.abs(rec.torque) / limit;
        const who = tname(p.id);
        if (rec.loadRatio >= 1) {
          rec.status = "fault";
          active.set(`${p.id}:overload`, { severity: "fault", partId: p.id, value: Math.abs(rec.torque), limit, unit: "N·m",
            message: `${who} overloaded: ${f(Math.abs(rec.torque), 3)} N·m exceeds its ${f(limit, 3)} N·m rating (${f(rec.loadRatio * 100, 0)}%)` });
        } else if (rec.loadRatio >= WARN_RATIO) {
          rec.status = "warn";
          active.set(`${p.id}:high-load`, { severity: "warn", partId: p.id, value: Math.abs(rec.torque), limit, unit: "N·m",
            message: `${who} is at ${f(rec.loadRatio * 100, 0)}% of its torque rating (${f(Math.abs(rec.torque), 3)} of ${f(limit, 3)} N·m)` });
        }
      }
      partRecs.push(rec); recById.set(p.id, rec);
    }
    for (const tr of trees) {
      const rec = recById.get(tr.motorId)!;
      if (tr.stalled) {
        rec.status = "fault";
        active.set(`${tr.motorId}:stall`, { severity: "fault", partId: tr.motorId, value: tr.Tc, limit: tr.S, unit: "N·m",
          message: `Motor stalled: ${label(tr.motorId)} must supply ${f(tr.Tc, 3)} N·m but its stall torque is ${f(tr.S, 3)} N·m` });
      }
    }
    for (const mp of fighting) {
      const rec = recById.get(mp.id)!;
      rec.status = "warn";
      active.set(`${mp.id}:fight`, { severity: "warn", partId: mp.id,
        message: `Two motors fight each other: ${label(mp.id)} is coupled to a drivetrain already driven by another motor. Only the first motor drives it` });
    }
    for (const rec of partRecs) {
      const s = status.get(rec.p.id);
      if (s && rank[s] > rank[rec.status]) rec.status = s;
    }

    // events (once per transition)
    for (const [cause, a] of active) {
      if (this.emitted.has(cause)) continue;
      this.emitted.add(cause);
      this.pending.push({ severity: a.severity, cause, partId: a.partId, connId: a.connId, message: a.message, value: a.value, limit: a.limit, unit: a.unit, t: this.t });
    }
    for (const cause of Array.from(this.emitted)) if (!active.has(cause)) this.emitted.delete(cause);
    this.faultFlag = Array.from(active.values()).some((a) => a.severity === "fault");

    // dynamic state bookkeeping
    const motorState = new Map<string, { w: number; th: number }>();
    for (const tr of trees) motorState.set(tr.motorId, this.motorState.get(tr.motorId) ?? { w: 0, th: 0 });
    for (const tr of trees) if (tr.stalled || tr.jam) motorState.get(tr.motorId)!.w = 0;
    this.motorState = motorState;
    const springs = scene.parts.filter((p) => p.type === "spring-mass");
    const springState = new Map<string, { x: number; v: number }>();
    for (const p of springs) springState.set(p.id, this.springState.get(p.id) ?? { x: num(p.params.x0, 0.05), v: 0 });
    this.springState = springState;

    // globals: output body = deepest driven group
    let outGroup = -1, bestDepth = -1;
    for (const tr of trees) for (const gi of tr.order) if (groups[gi].depth > bestDepth) { bestDepth = groups[gi].depth; outGroup = gi; }
    let pin = 0, pout = 0;
    for (const tr of trees) pin += tr.T * tr.wss;
    for (const rec of partRecs) {
      if (rec.p.type === "load-torque" && rec.g >= 0 && groups[rec.g].tree >= 0) pout += rec.torque * groups[rec.g].omegaSS;
    }
    let efficiency = 0;
    if (pin > 1e-12) efficiency = Math.min(1, pout / pin);
    else if (outGroup >= 0) efficiency = groups[outGroup].eta;
    const ratio = outGroup >= 0 && groups[outGroup].k !== 0 ? 1 / Math.abs(groups[outGroup].k) : NaN;

    // notes
    const notes: string[] = [];
    const drivetrain = scene.parts.some((p) => rotating(p));
    if (motors.length === 0 && (drivetrain || scene.parts.length === 0)) notes.push("No motor");
    for (const p of scene.parts) {
      if (!rotating(p) || touches.has(p.id)) continue;
      notes.push(`${tname(p.id)} is not connected to anything`);
    }
    if (motors.length > 0) {
      for (const p of scene.parts) {
        if (!rotating(p) || p.type === "motor" || !touches.has(p.id)) continue;
        const g = groupOf.get(p.id);
        if (g !== undefined && groups[g].tree < 0) notes.push(`${tname(p.id)} is not driven by any motor`);
      }
    }
    if (fighting.length > 0) notes.push("Two motors fight each other");

    const edgeByConn = new Map<string, Edge>();
    for (const e of edges) edgeByConn.set(e.conn.id, e);
    this.model = { groups, edges, trees, parts: partRecs, partById, recById, edgeByConn, springs, notes, outGroup, ratio, efficiency };
    this.dirty = true;
  }

  /* ---------------------------------------------------------------- */
  /* Snapshot                                                           */
  /* ---------------------------------------------------------------- */

  private build(): Snapshot {
    const m = this.model!;
    const groupW = (g: number): number => {
      if (g < 0) return 0;
      const G = m.groups[g];
      if (G.tree < 0) return 0;
      const st = this.motorState.get(m.trees[G.tree].motorId);
      return st ? G.k * st.w + 0 : 0;
    };
    const groupTh = (g: number): number => {
      if (g < 0) return 0;
      const G = m.groups[g];
      if (G.tree < 0) return 0;
      const st = this.motorState.get(m.trees[G.tree].motorId);
      return st ? G.k * st.th + 0 : 0;
    };

    const parts: Record<string, ItemState> = {};
    let motorPower = 0, outPower = 0;
    for (const rec of m.parts) {
      const { p, g } = rec;
      const w = groupW(g), th = groupTh(g), rpm = w * RPM;
      let values: Record<string, number> = {};
      switch (p.type) {
        case "motor": {
          const power = rec.torque * Math.abs(w);
          motorPower += power;
          values = { rpm, torque: rec.torque, power, angle: th, loadRatio: rec.loadRatio };
          break;
        }
        case "gear":
          values = { rpm, torque: rec.torque, angle: th, loadRatio: rec.loadRatio,
            pitchRadius: Math.max(1, num(p.params.teeth, 20)) * num(p.params.module, 1.5) / 2000 };
          break;
        case "shaft": values = { rpm, torque: rec.torque, loadRatio: rec.loadRatio }; break;
        case "pulley": values = { rpm, torque: rec.torque, angle: th }; break;
        case "flywheel": values = { rpm, angle: th, energy: 0.5 * Math.max(0, num(p.params.inertia, 0.01)) * w * w, torque: rec.torque }; break;
        case "load-torque": {
          const power = rec.torque * Math.abs(w);
          outPower += power;
          values = { rpm, torque: rec.torque, power };
          break;
        }
        case "bearing": values = { rpm, torque: rec.torque }; break;
        case "crank-slider": {
          const r = Math.max(0, num(p.params.crankRadius, 20)) / 1000;
          const L = Math.max(r, num(p.params.rodLength, 80) / 1000);
          const s = Math.sin(th);
          values = { angle: th, position: r * Math.cos(th) + Math.sqrt(Math.max(0, L * L - r * r * s * s)), stroke: 2 * r };
          break;
        }
        case "spring-mass": {
          const st = this.springState.get(p.id);
          const mass = Math.max(1e-9, num(p.params.mass, 1)), k = num(p.params.stiffness, 100), c = num(p.params.damping, 0.5);
          const x = st ? st.x : 0, v = st ? st.v : 0;
          const wn = Math.sqrt(Math.max(0, k) / mass);
          const zeta = wn > 0 ? c / (2 * mass * wn) : 0;
          const period = wn > 0 && zeta < 1 ? TAU / (wn * Math.sqrt(1 - zeta * zeta)) : NaN;
          values = { x, v, energy: 0.5 * mass * v * v + 0.5 * k * x * x, period };
          break;
        }
      }
      parts[p.id] = { status: rec.status, values };
    }

    const connections: Record<string, ItemState> = {};
    for (const c of this.scene.connections) {
      const ea = m.recById.get(c.a.part), eb = m.recById.get(c.b.part);
      const e = m.edgeByConn.get(c.id);
      if (e) {
        const gc = e.used ? e.child : -1;
        const gp = e.used ? (e.child === e.ga ? e.gb : e.ga) : -1;
        const rpmChild = groupW(gc) * RPM, rpmParent = groupW(gp) * RPM;
        connections[c.id] = { status: e.status, values: {
          ratio: e.ratio, efficiency: e.eff, torque: e.used ? e.tChild : 0, rpmIn: rpmParent, rpmOut: rpmChild,
          ...(e.kind === "mate" ? { centreDistance: e.dist, idealDistance: e.ideal } : {}),
        } };
      } else if (c.kind === "shaft" && ea && eb && ea.g >= 0) {
        connections[c.id] = { status: "ok", values: { rpm: groupW(ea.g) * RPM, torque: m.groups[ea.g].tree >= 0 ? m.groups[ea.g].T : 0 } };
      } else connections[c.id] = { status: "ok", values: {} };
    }

    let inputRpm = 0, outputRpm = 0;
    if (m.outGroup >= 0) {
      const tr = m.trees[m.groups[m.outGroup].tree];
      const st = this.motorState.get(tr.motorId);
      inputRpm = st ? st.w * RPM : 0;
      outputRpm = groupW(m.outGroup) * RPM;
    }
    return {
      t: this.t, fault: this.faultFlag, parts, connections,
      globals: { inputRpm, outputRpm, ratio: m.ratio, efficiency: m.efficiency, motorPowerW: motorPower, outputPowerW: outPower },
      notes: m.notes.slice(),
    };
  }
}
