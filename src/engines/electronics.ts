/**
 * Electronics engine (see docs/MODELS.md).
 * Dense nodal analysis (Norton equivalents for sources so no branch unknowns are needed),
 * Gaussian elimination with partial pivoting, damped Newton for junctions (SPICE-style pnjlim),
 * backward-Euler companion models for C and L. Instruments are ideal and excluded from the netlist.
 *
 * Fault model: a part that crosses its fault threshold is marked failed, stops conducting
 * (open circuit) and stays failed until reset(). step() is then a no-op.
 * If several parts exceed their fault threshold at once only the worst offender (relative to its
 * own threshold) fails first; the circuit is re-solved and the others are re-checked.
 */
import type {
  Engine, EngineEvent, ItemState, LabType, Part, PartStatus, ProbeRequest, Scene,
  SceneChange, Severity, Snapshot,
} from "../lab/types";

const GMIN = 1e-12;
const VT = 0.025852;
const N_IDEAL = 2;
const MAX_NEWTON = 300;
const MAX_SUBSTEPS = 20000;

const PINS: Record<string, string[]> = {
  resistor: ["a", "b"], capacitor: ["a", "b"], inductor: ["a", "b"], switch: ["a", "b"], bulb: ["a", "b"],
  electrolytic: ["+", "-"],
  led: ["A", "K"], diode: ["A", "K"], zener: ["A", "K"],
  battery: ["+", "-"], "dc-source": ["+", "-"], "function-gen": ["+", "-"],
  potentiometer: ["a", "w", "b"],
  ground: ["g"],
};
const INSTRUMENTS = new Set(["multimeter", "ammeter", "voltmeter", "oscilloscope", "logic-probe"]);
const isJunction = (t: string) => t === "led" || t === "diode" || t === "zener";
const isSource = (t: string) => t === "battery" || t === "dc-source" || t === "function-gen";

const num = (v: unknown, d: number): number => (typeof v === "number" && isFinite(v) ? v : d);

function fmt(v: number, unit: string): string {
  const a = Math.abs(v);
  if (!isFinite(a)) return `${v} ${unit}`;
  if (a === 0) return `0 ${unit}`;
  const table: Array<[number, string]> = [[1e9, "G"], [1e6, "M"], [1e3, "k"], [1, ""], [1e-3, "m"], [1e-6, "µ"], [1e-9, "n"]];
  let scale = 1e-9, pre = "n";
  for (const [s, p] of table) if (a >= s * 0.9995) { scale = s; pre = p; break; }
  return `${Number((v / scale).toPrecision(3))} ${pre}${unit}`;
}

interface State { vc: number; iL: number; vj: number; /** thermally averaged power (W) and its pending next value */ pf: number; pfn: number }

interface El {
  id: string; type: string; label: string;
  na: number; nb: number; nw: number;
  q: Record<string, number>;
  st: State;
  // junction constants
  Is: number; nVt: number; vcrit: number; hasBd: boolean; vz: number; vtb: number; ikb: number; vcritB: number;
  // latest companion current (C, L)
  cur: number;
}

interface Ev {
  el: El; values: Record<string, number>; status: PartStatus; rank: 0 | 1 | 2; ratio: number; score: number;
  faulted: boolean;
  ing: string; past: string; measure: number; limit: number; unit: string;
  causeW: string; causeF: string; failText: string;
}

function pnjlim(vnew: number, vold: number, vt: number, vcrit: number): number {
  if (vnew > vcrit && Math.abs(vnew - vold) > 2 * vt) {
    if (vold > 0) {
      const arg = 1 + (vnew - vold) / vt;
      vnew = arg > 0 ? vold + vt * Math.log(arg) : vcrit;
    } else {
      vnew = vt * Math.log(vnew / vt);
    }
  }
  return vnew;
}

/** In-place Gaussian elimination with partial pivoting; solution left in b. Returns false on non-finite result. */
function solveDense(A: Float64Array, b: Float64Array, n: number): boolean {
  for (let k = 0; k < n; k++) {
    let p = k, best = Math.abs(A[k * n + k]);
    for (let r = k + 1; r < n; r++) {
      const v = Math.abs(A[r * n + k]);
      if (v > best) { best = v; p = r; }
    }
    if (p !== k) {
      for (let c = 0; c < n; c++) { const t = A[k * n + c]; A[k * n + c] = A[p * n + c]; A[p * n + c] = t; }
      const t = b[k]; b[k] = b[p]; b[p] = t;
    }
    let piv = A[k * n + k];
    if (Math.abs(piv) < 1e-30) { piv = piv < 0 ? -1e-30 : 1e-30; A[k * n + k] = piv; }
    for (let r = k + 1; r < n; r++) {
      const f = A[r * n + k] / piv;
      if (f === 0) continue;
      for (let c = k; c < n; c++) A[r * n + c] -= f * A[k * n + c];
      b[r] -= f * b[k];
    }
  }
  for (let r = n - 1; r >= 0; r--) {
    let s = b[r];
    for (let c = r + 1; c < n; c++) s -= A[r * n + c] * b[c];
    b[r] = s / A[r * n + r];
    if (!isFinite(b[r])) return false;
  }
  return true;
}

export class ElectronicsEngine implements Engine {
  readonly labType: LabType = "electronics";
  private scene: Scene = { labType: "electronics", parts: [], connections: [] };
  private t = 0;
  private pending: EngineEvent[] = [];
  private cache: Snapshot | null = null;
  private dirty = true;

  private states = new Map<string, State>();
  private faulted = new Set<string>();
  private peak = new Map<string, number>();
  private levels = new Map<string, number>();

  // compiled netlist
  private els: El[] = [];
  private elById = new Map<string, El>();
  private pinNode = new Map<string, number>();
  private nNodes = 1;
  private A = new Float64Array(0);
  private b = new Float64Array(0);
  private x = new Float64Array(1);
  private notes: string[] = [];
  private lastEvs: Ev[] = [];
  private hStatic = 1e-3;

  /* ---------------------------------------------------------------- */
  /* Engine API                                                         */
  /* ---------------------------------------------------------------- */

  init(scene: Scene): void {
    this.scene = JSON.parse(JSON.stringify(scene));
    this.states.clear();
    this.clearRuntime();
    this.rebuild();
    this.settle(this.hStatic, 0);
  }

  reset(): void {
    this.states.clear();
    this.clearRuntime();
    this.rebuild();
    this.settle(this.hStatic, 0);
  }

  private clearRuntime(): void {
    this.t = 0;
    this.pending = [];
    this.faulted.clear();
    this.peak.clear();
    this.levels.clear();
  }

  apply(change: SceneChange): void {
    const s = this.scene;
    const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));
    switch (change.type) {
      case "add_part": s.parts = s.parts.filter((p) => p.id !== change.part.id).concat([clone(change.part)]); break;
      case "update_part": s.parts = s.parts.map((p) => (p.id === change.part.id ? clone(change.part) : p)); break;
      case "remove_part":
        s.parts = s.parts.filter((p) => p.id !== change.id);
        s.connections = s.connections.filter((c) => c.a.part !== change.id && c.b.part !== change.id);
        this.states.delete(change.id);
        this.faulted.delete(change.id);
        this.peak.delete(change.id);
        this.levels.delete(change.id);
        break;
      case "add_conn": s.connections = s.connections.filter((c) => c.id !== change.conn.id).concat([clone(change.conn)]); break;
      case "update_conn": s.connections = s.connections.map((c) => (c.id === change.conn.id ? clone(change.conn) : c)); break;
      case "remove_conn": s.connections = s.connections.filter((c) => c.id !== change.id); break;
    }
    this.rebuild();
    this.settle(this.hStatic, this.t);
  }

  events(): EngineEvent[] {
    const e = this.pending;
    this.pending = [];
    return e;
  }

  snapshot(): Snapshot {
    if (this.dirty || !this.cache) this.buildSnapshot();
    this.cache!.t = this.t;
    this.cache!.fault = this.faulted.size > 0;
    return this.cache!;
  }

  step(dt: number): void {
    if (!(dt > 0) || this.faulted.size > 0) return;
    let hmax = 1e-3;
    for (const el of this.els) {
      if (el.type === "function-gen" && !this.faulted.has(el.id)) {
        const f = Math.abs(el.q.frequency);
        if (f > 0) hmax = Math.min(hmax, 1 / (40 * f));
      }
    }
    const n = Math.min(MAX_SUBSTEPS, Math.max(1, Math.ceil(dt / hmax - 1e-9)));
    const h = dt / n;
    for (let k = 0; k < n; k++) {
      const tNew = this.t + h;
      this.settle(h, tNew);
      this.t = tNew;
      // commit reactive state (faulted parts do not conduct, so their state is frozen)
      for (const el of this.els) {
        if (this.faulted.has(el.id)) continue;
        el.st.pf = el.st.pfn;
        if (el.type === "capacitor" || el.type === "electrolytic") {
          el.st.vc += (el.cur * h) / Math.max(el.q.capacitance, 1e-15);
        } else if (el.type === "inductor") {
          el.st.iL = el.cur;
        }
      }
      if (this.faulted.size > 0) break;
    }
    this.dirty = true;
  }

  readings(requests: ProbeRequest[]): Record<string, number> {
    const out: Record<string, number> = {};
    for (const r of requests) {
      let v = NaN;
      if (r.kind === "voltage" && r.a && r.b) {
        const na = this.pinNode.get(`${r.a.part}.${r.a.pin}`);
        const nb = this.pinNode.get(`${r.b.part}.${r.b.pin}`);
        if (na !== undefined && nb !== undefined) v = this.x[na] - this.x[nb];
      } else if (r.kind === "current" && r.part) {
        const ev = this.lastEvs.find((e) => e.el.id === r.part);
        if (ev) {
          const val = ev.values;
          v = ev.el.type === "potentiometer" ? val.i_aw : val.i;
          if (v === undefined) v = NaN;
        }
      } else if (r.kind === "resistance" && r.a && r.b) {
        const na = this.pinNode.get(`${r.a.part}.${r.a.pin}`);
        const nb = this.pinNode.get(`${r.b.part}.${r.b.pin}`);
        if (na !== undefined && nb !== undefined) v = this.measureResistance(na, nb);
      }
      out[r.id] = v;
    }
    return out;
  }

  /* ---------------------------------------------------------------- */
  /* Netlist                                                            */
  /* ---------------------------------------------------------------- */

  private rebuild(): void {
    const parts = this.scene.parts.filter((p) => !INSTRUMENTS.has(p.type) && PINS[p.type]);
    const partSet = new Map<string, Part>();
    for (const p of parts) partSet.set(p.id, p);

    const keyIdx = new Map<string, number>();
    const parent: number[] = [];
    const keys: string[] = [];
    const idOf = (k: string): number => {
      let i = keyIdx.get(k);
      if (i === undefined) { i = parent.length; keyIdx.set(k, i); parent.push(i); keys.push(k); }
      return i;
    };
    const find = (i: number): number => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
    const union = (a: number, b: number) => { const ra = find(a), rb = find(b); if (ra !== rb) parent[rb] = ra; };

    for (const p of parts) for (const pin of PINS[p.type]) idOf(`${p.id}.${pin}`);
    const degree = new Map<number, number>();
    for (const c of this.scene.connections) {
      const pa = partSet.get(c.a.part), pb = partSet.get(c.b.part);
      if (!pa || !pb) continue; // instrument or unknown part: ignored
      if (!PINS[pa.type].includes(c.a.pin) || !PINS[pb.type].includes(c.b.pin)) continue;
      const ia = idOf(`${pa.id}.${c.a.pin}`), ib = idOf(`${pb.id}.${c.b.pin}`);
      union(ia, ib);
      degree.set(ia, (degree.get(ia) ?? 0) + 1);
      degree.set(ib, (degree.get(ib) ?? 0) + 1);
    }

    // ground reference
    const grounds = parts.filter((p) => p.type === "ground");
    let gndKey: string | null = null;
    if (grounds.length) {
      gndKey = `${grounds[0].id}.g`;
      for (const g of grounds) union(idOf(gndKey), idOf(`${g.id}.g`));
    } else {
      const src = parts.find((p) => p.type === "battery" || p.type === "dc-source") ?? parts.find((p) => p.type === "function-gen");
      if (src) gndKey = `${src.id}.-`;
    }

    const rootNode = new Map<number, number>();
    let next = 1;
    if (gndKey) rootNode.set(find(idOf(gndKey)), 0);
    this.pinNode = new Map();
    for (let i = 0; i < parent.length; i++) {
      const r = find(i);
      let n = rootNode.get(r);
      if (n === undefined) { n = next++; rootNode.set(r, n); }
      this.pinNode.set(keys[i], n);
    }
    this.nNodes = next;
    const n = next - 1;
    this.A = new Float64Array(n * n);
    this.b = new Float64Array(n);
    const prevX = this.x;
    this.x = new Float64Array(next);
    for (let i = 0; i < Math.min(prevX.length, next); i++) this.x[i] = prevX[i];

    // elements
    this.els = [];
    this.elById = new Map();
    for (const p of parts) {
      if (p.type === "ground") continue;
      const pins = PINS[p.type];
      let st = this.states.get(p.id);
      if (!st) { st = { vc: 0, iL: 0, vj: 0, pf: 0, pfn: 0 }; this.states.set(p.id, st); }
      const q: Record<string, number> = {};
      const pr = p.params ?? {};
      const g = (k: string, d: number) => { q[k] = num(pr[k], d); };
      switch (p.type) {
        case "resistor": g("resistance", 1000); g("ratedPowerW", 0.25); break;
        case "capacitor": case "electrolytic": g("capacitance", 1e-6); g("maxVoltage", 50); g("esr", 0.01); break;
        case "inductor": g("inductance", 1e-3); g("ratedCurrentA", 1); g("dcr", 0.1); break;
        case "led": g("forwardVoltage", 2.0); g("ratedCurrentA", 0.02); g("burnFactor", 3); break;
        case "diode": g("forwardVoltage", 0.7); g("ratedCurrentA", 1); g("maxReverseVoltage", 100); break;
        case "zener": g("zenerVoltage", 5.1); g("ratedPowerW", 0.5); g("forwardVoltage", 0.7); break;
        case "battery": case "dc-source": g("voltage", 9); g("internalResistance", 0.1); g("maxCurrentA", 5); break;
        case "switch": g("onResistance", 0.01); q.closed = pr.closed === true || pr.closed === 1 || pr.closed === "true" ? 1 : 0; break;
        case "potentiometer": g("resistance", 10000); g("wiper", 0.5); g("ratedPowerW", 0.5); break;
        case "function-gen": g("amplitude", 5); g("frequency", 1000); g("offset", 0); g("outputResistance", 50);
          q.wave = pr.waveform === "square" ? 1 : pr.waveform === "triangle" ? 2 : pr.waveform === "dc" ? 3 : 0; break;
        case "bulb": g("resistance", 100); g("ratedPowerW", 1); break;
      }
      const node = (pin: string) => this.pinNode.get(`${p.id}.${pin}`) ?? 0;
      const el: El = {
        id: p.id, type: p.type, label: p.label || p.id,
        na: node(pins[0]), nb: node(pins[pins.length === 3 ? 2 : 1]), nw: pins.length === 3 ? node("w") : 0,
        q, st, Is: 0, nVt: 0, vcrit: 0, hasBd: false, vz: 0, vtb: 0.04, ikb: 1e-3, vcritB: 0, cur: 0,
      };
      if (isJunction(p.type)) {
        const vf = Math.max(0.1, q.forwardVoltage);
        const iref = p.type === "led" ? q.ratedCurrentA : p.type === "diode" ? q.ratedCurrentA : 0.01;
        el.nVt = N_IDEAL * VT;
        el.Is = Math.max(1e-30, iref / (Math.exp(Math.min(vf / el.nVt, 80)) - 1));
        el.vcrit = el.nVt * Math.log(el.nVt / (Math.SQRT2 * el.Is));
        if (p.type !== "led") {
          el.hasBd = true;
          el.vz = p.type === "zener" ? Math.max(0.5, q.zenerVoltage) : Math.max(1, q.maxReverseVoltage);
          el.vcritB = el.vtb * Math.log(el.vtb / (Math.SQRT2 * el.ikb));
        }
      }
      this.els.push(el);
      this.elById.set(p.id, el);
    }

    // notes
    const notes: string[] = [];
    const hasSource = parts.some((p) => isSource(p.type));
    if (parts.length && !hasSource) notes.push("Circuit has no source");
    if (parts.length && !gndKey) notes.push("No ground reference");
    for (const p of parts) {
      if (p.type === "ground") continue;
      for (const pin of PINS[p.type]) {
        if (p.type === "potentiometer" && pin === "w") continue;
        const k = idOf(`${p.id}.${pin}`);
        const r = find(k);
        let size = 0;
        for (let i = 0; i < parent.length; i++) if (find(i) === r) size++;
        if (size === 1) notes.push(`Floating pin on ${p.label || p.id}.${pin}`);
      }
    }
    this.notes = notes;
  }

  /* ---------------------------------------------------------------- */
  /* Numerics                                                           */
  /* ---------------------------------------------------------------- */

  private emf(el: El, t: number): number {
    if (el.type !== "function-gen") return el.q.voltage;
    const { amplitude: a, frequency: f, offset: o } = el.q;
    switch (el.q.wave) {
      case 3: return o + a;
      case 1: { const fr = f * t - Math.floor(f * t); return o + (fr < 0.5 ? a : -a); }
      case 2: { const fr = f * t - Math.floor(f * t); const tri = fr < 0.25 ? 4 * fr : fr < 0.75 ? 2 - 4 * fr : 4 * fr - 4; return o + a * tri; }
      default: return o + a * Math.sin(2 * Math.PI * f * t);
    }
  }

  private junction(el: El, v: number): { i: number; g: number } {
    const e = Math.exp(Math.min(v / el.nVt, 80));
    let i = el.Is * (e - 1);
    let g = (el.Is * e) / el.nVt + GMIN;
    if (el.hasBd) {
      const eb = Math.exp(Math.min((-v - el.vz) / el.vtb, 80));
      i -= el.ikb * eb;
      g += (el.ikb * eb) / el.vtb;
    }
    return { i, g };
  }

  private limitJ(el: El, raw: number, old: number): number {
    let v = pnjlim(raw, old, el.nVt, el.vcrit);
    if (el.hasBd) {
      const vm = pnjlim(-v - el.vz, -old - el.vz, el.vtb, el.vcritB);
      v = -(vm + el.vz);
    }
    return v;
  }

  /** Stamp the whole network. dc=true: sources zeroed, C open, L = dcr, junctions linearised at 0 V. */
  private stamp(A: Float64Array, b: Float64Array, n: number, h: number, t: number, dc: boolean): void {
    A.fill(0); b.fill(0);
    const g = (i: number, j: number, val: number) => {
      if (i > 0) A[(i - 1) * n + (i - 1)] += val;
      if (j > 0) A[(j - 1) * n + (j - 1)] += val;
      if (i > 0 && j > 0) { A[(i - 1) * n + (j - 1)] -= val; A[(j - 1) * n + (i - 1)] -= val; }
    };
    const inj = (i: number, val: number) => { if (i > 0) b[i - 1] += val; };
    for (const el of this.els) {
      if (this.faulted.has(el.id)) continue;
      const { na, nb, q } = el;
      switch (el.type) {
        case "resistor": case "bulb": g(na, nb, 1 / Math.max(q.resistance, 1e-9)); break;
        case "potentiometer": {
          const w = Math.min(1, Math.max(0, q.wiper));
          g(na, el.nw, 1 / Math.max(q.resistance * w, 1e-3));
          g(el.nw, nb, 1 / Math.max(q.resistance * (1 - w), 1e-3));
          break;
        }
        case "switch": if (q.closed) g(na, nb, 1 / Math.max(q.onResistance, 1e-6)); break;
        case "capacitor": case "electrolytic": {
          if (dc) break;
          const geq = 1 / (Math.max(q.esr, 1e-6) + h / Math.max(q.capacitance, 1e-15));
          g(na, nb, geq);
          inj(na, geq * el.st.vc); inj(nb, -geq * el.st.vc);
          break;
        }
        case "inductor": {
          if (dc) { g(na, nb, 1 / Math.max(q.dcr, 1e-6)); break; }
          const k = 1 + (h * q.dcr) / q.inductance;
          const geq = h / q.inductance / k;
          const ieq = el.st.iL / k;
          g(na, nb, geq); inj(na, -ieq); inj(nb, ieq);
          break;
        }
        case "led": case "diode": case "zener": {
          const v = dc ? 0 : el.st.vj;
          const d = this.junction(el, v);
          g(na, nb, d.g);
          if (!dc) { const ieq = d.i - d.g * v; inj(na, -ieq); inj(nb, ieq); }
          break;
        }
        case "battery": case "dc-source": case "function-gen": {
          const r = Math.max(el.type === "function-gen" ? q.outputResistance : q.internalResistance, 1e-6);
          const G = 1 / r;
          g(na, nb, G);
          if (!dc) { const e = this.emf(el, t); inj(na, G * e); inj(nb, -G * e); }
          break;
        }
      }
    }
    for (let i = 0; i < n; i++) A[i * n + i] += GMIN;
  }

  private solveNetwork(h: number, t: number): void {
    const n = this.nNodes - 1;
    if (n <= 0) return;
    const junctions = this.els.filter((e) => isJunction(e.type) && !this.faulted.has(e.id));
    const iters = junctions.length ? MAX_NEWTON : 1;
    for (let it = 0; it < iters; it++) {
      this.stamp(this.A, this.b, n, h, t, false);
      if (!solveDense(this.A, this.b, n)) break;
      for (let i = 0; i < n; i++) this.x[i + 1] = this.b[i];
      let conv = true;
      for (const el of junctions) {
        const raw = this.x[el.na] - this.x[el.nb];
        const lim = this.limitJ(el, raw, el.st.vj);
        if (Math.abs(raw - el.st.vj) > 1e-7 + 1e-6 * Math.abs(raw)) conv = false;
        el.st.vj = lim;
      }
      if (conv) break;
    }
    // faulted junctions no longer conduct; keep their junction state at the node voltage for display
    for (const el of this.els) if (isJunction(el.type) && this.faulted.has(el.id)) el.st.vj = this.x[el.na] - this.x[el.nb];
  }

  private measureResistance(na: number, nb: number): number {
    if (na === nb) return 0;
    const n = this.nNodes - 1;
    if (n <= 0) return Infinity;
    const A = new Float64Array(n * n), b = new Float64Array(n);
    this.stamp(A, b, n, 1e-3, this.t, true);
    if (na > 0) b[na - 1] += 1;
    if (nb > 0) b[nb - 1] -= 1;
    if (!solveDense(A, b, n)) return NaN;
    const r = (na > 0 ? b[na - 1] : 0) - (nb > 0 ? b[nb - 1] : 0);
    return r > 1e9 ? Infinity : Math.max(0, r);
  }

  /* ---------------------------------------------------------------- */
  /* Evaluation, faults and events                                      */
  /* ---------------------------------------------------------------- */

  /** Power ratings are about heating, so they use a thermal average (tau 0.25 s), not the instantaneous value. */
  private thermal(el: El, p: number, h: number): number {
    const k = 1 - Math.exp(-Math.max(h, 0) / 0.25);
    el.st.pfn = el.st.pf + (Math.abs(p) - el.st.pf) * k;
    return el.st.pfn;
  }

  private evaluate(h: number, t: number): Ev[] {
    const X = this.x;
    const evs: Ev[] = [];
    for (const el of this.els) {
      const { q } = el;
      const faulted = this.faulted.has(el.id);
      const v = X[el.na] - X[el.nb];
      const values: Record<string, number> = {};
      let ratio = 0, warnAt = 1, failAt = 2, measure = 0, limit = 1, unit = "W";
      let ing = "dissipating", past = "dissipated", causeW = "over-power", causeF = "burned-out", failText = "burned out";
      let forceFail = false, forceScore = 0;
      el.cur = 0;
      switch (el.type) {
        case "resistor": case "bulb": {
          const i = faulted ? 0 : v / Math.max(q.resistance, 1e-9);
          const p = v * i;
          Object.assign(values, { v, i, p });
          limit = q.ratedPowerW; measure = this.thermal(el, p, h); ratio = measure / limit;
          if (el.type === "bulb") { values.lit = Math.min(1.5, ratio); failText = "blown"; causeF = "blown"; }
          else values.limitRatio = ratio;
          if (el.type === "bulb") values.limitRatio = ratio;
          break;
        }
        case "potentiometer": {
          const w = Math.min(1, Math.max(0, q.wiper));
          const raw = Math.max(q.resistance * w, 1e-3), rwb = Math.max(q.resistance * (1 - w), 1e-3);
          const vaw = X[el.na] - X[el.nw], vwb = X[el.nw] - X[el.nb];
          const iaw = faulted ? 0 : vaw / raw, iwb = faulted ? 0 : vwb / rwb;
          const p = vaw * iaw + vwb * iwb;
          limit = q.ratedPowerW; measure = this.thermal(el, p, h); ratio = measure / limit;
          Object.assign(values, { v_aw: vaw, v_wb: vwb, i_aw: iaw, i_wb: iwb, p, limitRatio: ratio });
          break;
        }
        case "capacitor": case "electrolytic": {
          const geq = 1 / (Math.max(q.esr, 1e-6) + h / Math.max(q.capacitance, 1e-15));
          const i = faulted ? 0 : geq * (v - el.st.vc);
          el.cur = i;
          const vc = el.st.vc + (i * h) / Math.max(q.capacitance, 1e-15);
          const vcStore = faulted ? el.st.vc : vc;
          limit = q.maxVoltage; measure = Math.abs(v); ratio = measure / limit; warnAt = 1; failAt = 1.2;
          ing = "seeing"; past = "saw"; unit = "V"; causeW = "over-voltage"; causeF = "over-voltage-failure"; failText = "failed";
          Object.assign(values, { v, i, q: q.capacitance * vcStore, energy: 0.5 * q.capacitance * vcStore * vcStore, limitRatio: ratio });
          if (el.type === "electrolytic" && v < -1) {
            forceFail = true; forceScore = -v; measure = -v; limit = 1; causeF = "reverse-polarity"; failText = "failed from reverse polarity";
            ing = "reverse-biased at"; past = "was reverse-biased at";
          }
          break;
        }
        case "inductor": {
          const k = 1 + (h * q.dcr) / q.inductance;
          const geq = h / q.inductance / k;
          const i = faulted ? 0 : geq * v + el.st.iL / k;
          el.cur = i;
          limit = q.ratedCurrentA; measure = Math.abs(i); ratio = measure / limit;
          ing = "carrying"; past = "carried"; unit = "A"; causeW = "over-current";
          Object.assign(values, { v, i, energy: 0.5 * q.inductance * i * i, limitRatio: ratio });
          break;
        }
        case "led": case "diode": case "zener": {
          const i = faulted ? 0 : this.junction(el, v).i;
          const p = v * i;
          Object.assign(values, { v, i, p });
          if (el.type === "zener") {
            limit = q.ratedPowerW; measure = this.thermal(el, p, h); ratio = measure / limit;
          } else {
            limit = q.ratedCurrentA; measure = Math.max(0, i); ratio = measure / limit;
            ing = "carrying"; past = "carried"; unit = "A"; causeW = "over-current";
            failAt = el.type === "led" ? Math.max(1, q.burnFactor) : 3;
            if (el.type === "diode" && v < -q.maxReverseVoltage) {
              forceFail = true; forceScore = -v / q.maxReverseVoltage;
              causeF = "reverse-breakdown"; failText = "failed in reverse breakdown";
              ing = "seeing"; past = "saw"; unit = "V"; measure = -v; limit = q.maxReverseVoltage;
            }
          }
          values.limitRatio = ratio;
          if (el.type === "led") values.lit = i > 0 ? Math.min(1.5, ratio) : 0;
          break;
        }
        case "battery": case "dc-source": {
          const G = 1 / Math.max(q.internalResistance, 1e-6);
          const i = faulted ? 0 : G * (q.voltage - v);
          limit = q.maxCurrentA; measure = Math.abs(i); ratio = measure / limit;
          ing = "delivering"; past = "delivered"; unit = "A"; causeW = "over-current"; causeF = "short-circuit"; failText = "short circuit";
          Object.assign(values, { v, i, p: v * i, limitRatio: ratio });
          break;
        }
        case "function-gen": {
          const G = 1 / Math.max(q.outputResistance, 1e-6);
          const i = faulted ? 0 : G * (this.emf(el, t) - v);
          Object.assign(values, { v, i, p: v * i });
          break;
        }
        case "switch": {
          const i = q.closed && !faulted ? v / Math.max(q.onResistance, 1e-6) : 0;
          Object.assign(values, { closed: q.closed ? 1 : 0, i });
          break;
        }
      }
      let rank: 0 | 1 | 2 = 0;
      if (faulted) {
        rank = 2;
        if ("limitRatio" in values) values.limitRatio = this.peak.get(el.id) ?? values.limitRatio;
      } else if (forceFail || ratio > failAt) rank = 2;
      else if (ratio > warnAt) rank = 1;
      const score = forceFail ? Math.max(forceScore, ratio / failAt) : ratio / failAt;
      evs.push({
        el, values, status: rank === 2 ? "fault" : rank === 1 ? "warn" : "ok", rank, ratio, score, faulted,
        ing, past, measure, limit, unit, causeW, causeF, failText,
      });
    }
    return evs;
  }

  private emit(sev: Severity, ev: Ev, fault: boolean): void {
    const L = ev.el.label;
    const m = fmt(ev.measure, ev.unit), lim = fmt(ev.limit, ev.unit);
    const message = fault
      ? `${L} ${ev.failText}: it ${ev.past} ${m}; its rating is ${lim}`
      : `${L} is ${ev.ing} ${m}; its rating is ${lim}`;
    this.pending.push({
      severity: sev, cause: `${ev.el.id}:${fault ? ev.causeF : ev.causeW}`, partId: ev.el.id, message,
      value: ev.measure, limit: ev.limit, unit: ev.unit, t: this.t,
    });
  }

  /** Solve, check ratings, fail the worst offender, repeat; leaves the final state in lastEvs. */
  private settle(h: number, t: number): void {
    let evs: Ev[] = [];
    for (let guard = 0; guard <= this.els.length + 1; guard++) {
      this.solveNetwork(h, t);
      evs = this.evaluate(h, t);
      let worst: Ev | null = null;
      for (const ev of evs) if (ev.rank === 2 && !ev.faulted && (!worst || ev.score > worst.score)) worst = ev;
      if (!worst) break;
      // others that are overloaded at this instant get a warning
      for (const ev of evs) {
        if (ev !== worst && !ev.faulted && ev.rank >= 1 && (this.levels.get(ev.el.id) ?? 0) < 1) {
          this.levels.set(ev.el.id, 1);
          this.emit("warn", ev, false);
        }
      }
      this.faulted.add(worst.el.id);
      this.peak.set(worst.el.id, worst.ratio);
      this.levels.set(worst.el.id, 2);
      this.emit("fault", worst, true);
    }
    for (const ev of evs) {
      if (ev.faulted) continue;
      const lv = this.levels.get(ev.el.id) ?? 0;
      if (ev.rank === 0) this.levels.set(ev.el.id, 0);
      else if (ev.rank === 1 && lv < 1) { this.levels.set(ev.el.id, 1); this.emit("warn", ev, false); }
    }
    this.lastEvs = evs;
    this.dirty = true;
  }

  private buildSnapshot(): void {
    const parts: Record<string, ItemState> = {};
    let supplyV = 0, totalI = 0, totalP = 0, maxRatio = 0;
    for (const ev of this.lastEvs) {
      parts[ev.el.id] = { status: ev.status, values: ev.values };
      if (isSource(ev.el.type) && !ev.faulted) {
        supplyV += this.emf(ev.el, this.t);
        totalI += Math.abs(ev.values.i);
        totalP += Math.abs(ev.values.p);
      }
      const lr = ev.values.limitRatio;
      if (lr !== undefined && isFinite(lr) && lr > maxRatio) maxRatio = lr;
    }
    for (const p of this.scene.parts) if (p.type === "ground") parts[p.id] = { status: "ok", values: {} };
    const nodes: Record<string, number> = {};
    for (const [k, n] of this.pinNode) nodes[k] = this.x[n];
    this.cache = {
      t: this.t,
      fault: this.faulted.size > 0,
      parts,
      connections: {},
      globals: { supplyV, totalCurrentA: totalI, totalPowerW: totalP, maxLimitRatio: maxRatio },
      nodes,
      notes: this.notes.slice(),
    };
    this.dirty = false;
  }
}
