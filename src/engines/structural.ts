/**
 * Structural engine: 2D frame/truss, direct stiffness method (see docs/MODELS.md).
 * 3 DOF per node (ux, uy, rz). Truss members carry axial force only; beam members are
 * Euler-Bernoulli frame elements. Static: step(dt) only advances t.
 */
import type {
  Connection, Engine, EngineEvent, ItemState, LabType, Part, PartStatus, ProbeRequest, Scene,
  SceneChange, Severity, Snapshot,
} from "../lab/types";

interface Node {
  id: string; idx: number; x: number; y: number;
  supFix: [boolean, boolean, boolean]; settleY: number;
  intFix: [boolean, boolean, boolean];
  fx: number; fy: number; mz: number; nMembers: number; hasSupport: boolean;
}

interface Member {
  conn: Connection; i: number; j: number; L: number; c: number; s: number;
  A: number; E: number; I: number; yieldS: number; pinned: boolean; w: number; depth: number;
}

interface MemberResult {
  force: number; stress: number; strain: number; utilization: number; buckling: number;
  length: number; shear: number; moment: number; status: PartStatus;
}

interface Active { severity: Severity; message: string; partId?: string; connId?: string; value?: number; limit?: number; unit?: string }

const num = (v: unknown, d: number): number => (typeof v === "number" && isFinite(v) ? v : d);
const nm = (p: Part | undefined, fallback: string) => (p && p.label ? p.label : fallback);

export class StructuralEngine implements Engine {
  readonly labType: LabType = "structural";
  private scene: Scene = { labType: "structural", parts: [], connections: [] };
  private t = 0;
  private cache: Snapshot | null = null;
  private pending: EngineEvent[] = [];
  private emitted = new Set<string>();
  private results = new Map<string, MemberResult>();
  private jointVals = new Map<string, { ux: number; uy: number; u: number; rx: number; ry: number; rm: number }>();
  private faultFlag = false;
  private stable = true;

  init(scene: Scene): void {
    this.scene = JSON.parse(JSON.stringify(scene));
    this.t = 0;
    this.emitted.clear();
    this.pending = [];
    this.solve();
  }

  step(dt: number): void {
    if (dt > 0) {
      this.t += dt;
      if (this.cache) this.cache.t = this.t;
    }
  }

  reset(): void {
    this.t = 0;
    this.emitted.clear();
    this.pending = [];
    this.solve();
  }

  apply(change: SceneChange): void {
    const s = this.scene;
    switch (change.type) {
      case "add_part": s.parts = s.parts.filter((p) => p.id !== change.part.id).concat([JSON.parse(JSON.stringify(change.part))]); break;
      case "update_part": s.parts = s.parts.map((p) => (p.id === change.part.id ? JSON.parse(JSON.stringify(change.part)) : p)); break;
      case "remove_part":
        s.parts = s.parts.filter((p) => p.id !== change.id);
        s.connections = s.connections.filter((c) => c.a.part !== change.id && c.b.part !== change.id);
        break;
      case "add_conn": s.connections = s.connections.filter((c) => c.id !== change.conn.id).concat([JSON.parse(JSON.stringify(change.conn))]); break;
      case "update_conn": s.connections = s.connections.map((c) => (c.id === change.conn.id ? JSON.parse(JSON.stringify(change.conn)) : c)); break;
      case "remove_conn": s.connections = s.connections.filter((c) => c.id !== change.id); break;
    }
    this.solve();
  }

  events(): EngineEvent[] {
    const e = this.pending;
    this.pending = [];
    return e;
  }

  snapshot(): Snapshot {
    if (!this.cache) this.solve();
    this.cache!.t = this.t;
    return this.cache!;
  }

  readings(requests: ProbeRequest[]): Record<string, number> {
    if (!this.cache) this.solve();
    const out: Record<string, number> = {};
    for (const r of requests) {
      let v = NaN;
      if (r.kind === "force" && r.conn) v = this.results.get(r.conn)?.force ?? NaN;
      else if (r.kind === "stress" && r.conn) v = this.results.get(r.conn)?.stress ?? NaN;
      else if (r.kind === "displacement" && r.part) v = this.jointVals.get(r.part)?.u ?? NaN;
      else if (r.kind === "reaction" && r.part) {
        const j = this.jointVals.get(r.part);
        v = j ? Math.hypot(j.rx, j.ry) : NaN;
      }
      out[r.id] = v;
    }
    return out;
  }

  /* ---------------------------------------------------------------- */

  private solve(): void {
    const scene = this.scene;
    const partById = new Map<string, Part>();
    for (const p of scene.parts) partById.set(p.id, p);

    const nodes: Node[] = [];
    const nodeById = new Map<string, Node>();
    for (const p of scene.parts) {
      if (p.type !== "joint") continue;
      const n: Node = {
        id: p.id, idx: nodes.length, x: p.pos[0] / 1000, y: p.pos[1] / 1000,
        supFix: [false, false, false], settleY: 0, intFix: [false, false, false],
        fx: 0, fy: 0, mz: 0, nMembers: 0, hasSupport: false,
      };
      nodes.push(n); nodeById.set(p.id, n);
    }

    // members
    const members: Member[] = [];
    const hasBeam = new Set<string>();
    for (const c of scene.connections) {
      if (c.kind !== "member") continue;
      const na = nodeById.get(c.a.part), nb = nodeById.get(c.b.part);
      if (!na || !nb || na === nb) continue;
      const dx = nb.x - na.x, dy = nb.y - na.y, L = Math.hypot(dx, dy);
      if (L < 1e-9) continue;
      const A = num(c.params.A, 1e-3), I = num(c.params.I, 8.33e-8);
      const pinned = c.params.pinned === undefined ? true : !!c.params.pinned;
      members.push({
        conn: c, i: na.idx, j: nb.idx, L, c: dx / L, s: dy / L, A, E: num(c.params.E, 200e9), I,
        yieldS: num(c.params.yield, 250e6), pinned, w: pinned ? 0 : num(c.params.w, 0),
        depth: num(c.params.depth, Math.sqrt(12 * I / A)),
      });
      na.nMembers++; nb.nMembers++;
      if (!pinned) { hasBeam.add(na.id); hasBeam.add(nb.id); }
    }

    // supports and loads
    let anySupport = false, anyLoad = false, totalLoad = 0, nConstraints = 0;
    for (const c of scene.connections) {
      if (c.kind !== "mate") continue;
      const pa = partById.get(c.a.part), pb = partById.get(c.b.part);
      if (!pa || !pb) continue;
      let other: Part | undefined, joint: Node | undefined;
      if (pb.type === "joint") { joint = nodeById.get(pb.id); other = pa; }
      else if (pa.type === "joint") { joint = nodeById.get(pa.id); other = pb; }
      if (!joint || !other) continue;
      if (other.type === "support") {
        const kind = String(other.params.kind ?? "pin");
        const f = joint.supFix;
        if (kind === "pin") { f[0] = true; f[1] = true; }
        else if (kind === "roller-x") f[1] = true;
        else if (kind === "roller-y") f[0] = true;
        else if (kind === "fixed") { f[0] = f[1] = f[2] = true; }
        else { f[0] = true; f[1] = true; }
        joint.settleY = num(other.params.settlementY, 0);
        joint.hasSupport = true; anySupport = true;
      } else if (other.type === "load") {
        const fx = num(other.params.fx, 0), fy = num(other.params.fy, -1000), mz = num(other.params.mz, 0);
        joint.fx += fx; joint.fy += fy; joint.mz += mz;
        totalLoad += Math.hypot(fx, fy);
        anyLoad = true;
      }
    }
    for (const m of members) if (m.w) { totalLoad += Math.abs(m.w) * m.L; anyLoad = true; }

    // internal constraints
    for (const n of nodes) {
      if (n.nMembers === 0) n.intFix = [true, true, true];
      else if (!hasBeam.has(n.id)) n.intFix[2] = true;
    }

    const nn = nodes.length, ndof = 3 * nn;
    const K = new Float64Array(ndof * ndof);
    const F = new Float64Array(ndof);
    for (const n of nodes) { F[3 * n.idx] += n.fx; F[3 * n.idx + 1] += n.fy; F[3 * n.idx + 2] += n.mz; }

    const elems = members.map((m) => this.elementMatrices(m));
    members.forEach((m, e) => {
      const dofs = [3 * m.i, 3 * m.i + 1, 3 * m.i + 2, 3 * m.j, 3 * m.j + 1, 3 * m.j + 2];
      const { kg, fg } = elems[e];
      for (let a = 0; a < 6; a++) {
        F[dofs[a]] += fg[a];
        for (let b = 0; b < 6; b++) K[dofs[a] * ndof + dofs[b]] += kg[a * 6 + b];
      }
    });

    // partition
    const fixedVal = new Float64Array(ndof);
    const isFixed = new Array<boolean>(ndof).fill(false);
    const supDof = new Array<boolean>(ndof).fill(false);
    for (const n of nodes) {
      for (let d = 0; d < 3; d++) {
        const g = 3 * n.idx + d;
        if (n.supFix[d]) { isFixed[g] = true; supDof[g] = true; if (d === 1) fixedVal[g] = n.settleY; nConstraints++; }
        else if (n.intFix[d]) isFixed[g] = true;
      }
    }
    const free: number[] = [];
    for (let g = 0; g < ndof; g++) if (!isFixed[g]) free.push(g);
    const nf = free.length;

    const u = new Float64Array(ndof);
    for (let g = 0; g < ndof; g++) if (isFixed[g]) u[g] = fixedVal[g];

    let stable = true;
    if (nf > 0) {
      const A = new Float64Array(nf * nf);
      const b = new Float64Array(nf);
      for (let a = 0; a < nf; a++) {
        const ga = free[a];
        let rhs = F[ga];
        for (let g = 0; g < ndof; g++) if (isFixed[g] && fixedVal[g] !== 0) rhs -= K[ga * ndof + g] * fixedVal[g];
        b[a] = rhs;
        for (let c = 0; c < nf; c++) A[a * nf + c] = K[ga * ndof + free[c]];
      }
      const x = this.gauss(A, b, nf);
      if (!x) stable = false;
      else for (let a = 0; a < nf; a++) u[free[a]] = x[a];
    }
    // a structure with loads but without any constraint is always a mechanism
    if (!anySupport && members.length > 0) stable = false;
    this.stable = stable;
    if (!stable) u.fill(0);

    // reactions
    const react = new Float64Array(ndof);
    if (stable) {
      for (let g = 0; g < ndof; g++) {
        if (!supDof[g]) continue;
        let s = 0;
        for (let h = 0; h < ndof; h++) s += K[g * ndof + h] * u[h];
        react[g] = s - F[g];
      }
    }

    // member results
    this.results.clear();
    const active = new Map<string, Active>();
    let maxStress = 0, maxUtil = 0;
    members.forEach((m, e) => {
      const id = m.conn.id;
      const res: MemberResult = { force: 0, stress: 0, strain: 0, utilization: 0, buckling: 0, length: m.L, shear: 0, moment: 0, status: "ok" };
      if (stable) {
        const dofs = [3 * m.i, 3 * m.i + 1, 3 * m.i + 2, 3 * m.j, 3 * m.j + 1, 3 * m.j + 2];
        const ug = dofs.map((g) => u[g]);
        const { kl, feq, T } = elems[e];
        const ul = new Array<number>(6).fill(0);
        for (let a = 0; a < 6; a++) for (let b = 0; b < 6; b++) ul[a] += T[a * 6 + b] * ug[b];
        const f = new Array<number>(6).fill(0);
        for (let a = 0; a < 6; a++) {
          for (let b = 0; b < 6; b++) f[a] += kl[a * 6 + b] * ul[b];
          f[a] -= feq[a];
        }
        const N = (f[3] - f[0]) / 2;
        res.force = N;
        res.strain = N / (m.A * m.E);
        if (m.pinned) {
          res.stress = N / m.A;
        } else {
          const qy = -m.w * m.c;
          let Mmax = Math.max(Math.abs(f[2]), Math.abs(f[5]));
          if (qy !== 0) {
            const xs = -f[1] / qy;
            if (xs > 0 && xs < m.L) Mmax = Math.max(Mmax, Math.abs(-f[2] + f[1] * xs + qy * xs * xs / 2));
          }
          res.shear = Math.max(Math.abs(f[1]), Math.abs(f[4]));
          res.moment = Mmax;
          const sb = m.I > 0 ? Mmax * (m.depth / 2) / m.I : 0;
          const sg = N < 0 ? -1 : 1;
          res.stress = N / m.A + sg * sb;
        }
        res.utilization = m.yieldS > 0 ? Math.abs(res.stress) / m.yieldS : 0;
        if (N < 0 && m.I > 0) {
          const pcr = Math.PI * Math.PI * m.E * m.I / (m.L * m.L);
          res.buckling = Math.abs(N) / pcr;
        }
        maxStress = Math.max(maxStress, Math.abs(res.stress));
        maxUtil = Math.max(maxUtil, res.utilization);

        const pa = this.scene.parts.find((p) => p.id === m.conn.a.part);
        const pb = this.scene.parts.find((p) => p.id === m.conn.b.part);
        const label = `Member ${id} (${nm(pa, m.conn.a.part)}-${nm(pb, m.conn.b.part)})`;
        if (res.utilization >= 1) {
          res.status = "fault";
          active.set(`${id}:yield`, { severity: "fault", connId: id, value: Math.abs(res.stress) / 1e6, limit: m.yieldS / 1e6, unit: "MPa",
            message: `Member yielded: ${label} stress ${(Math.abs(res.stress) / 1e6).toFixed(1)} MPa exceeds yield ${(m.yieldS / 1e6).toFixed(0)} MPa (force ${(N / 1000).toFixed(2)} kN)` });
        }
        if (res.buckling >= 1) {
          res.status = "fault";
          const pcr = Math.abs(N) / res.buckling;
          active.set(`${id}:buckle`, { severity: "fault", connId: id, value: Math.abs(N) / 1000, limit: pcr / 1000, unit: "kN",
            message: `Member buckled: ${label} compression ${(Math.abs(N) / 1000).toFixed(2)} kN exceeds Euler load ${(pcr / 1000).toFixed(2)} kN (L = ${(m.L * 1000).toFixed(0)} mm)` });
        }
        if (res.status !== "fault" && (res.utilization > 0.8 || res.buckling > 0.8)) {
          res.status = "warn";
          const byBuckle = res.buckling > res.utilization;
          active.set(`${id}:warn`, { severity: "warn", connId: id, value: byBuckle ? res.buckling : res.utilization, limit: 1, unit: "",
            message: byBuckle
              ? `${label} is at ${(res.buckling * 100).toFixed(0)}% of its buckling load (${(Math.abs(N) / 1000).toFixed(2)} kN)`
              : `${label} is at ${(res.utilization * 100).toFixed(0)}% of yield (${(Math.abs(res.stress) / 1e6).toFixed(1)} MPa)` });
        }
      }
      this.results.set(id, res);
    });
    if (!stable && (members.length > 0 || anyLoad)) {
      active.set("structure:mechanism", { severity: "warn", message: "Structure is a mechanism (unstable): it can move without deforming. Add supports or members." });
    }

    // events
    for (const [cause, a] of active) {
      if (this.emitted.has(cause)) continue;
      this.emitted.add(cause);
      this.pending.push({ severity: a.severity, cause, partId: a.partId, connId: a.connId, message: a.message, value: a.value, limit: a.limit, unit: a.unit, t: this.t });
    }
    for (const cause of Array.from(this.emitted)) if (!active.has(cause)) this.emitted.delete(cause);
    this.faultFlag = Array.from(active.values()).some((a) => a.severity === "fault");

    // joint values
    this.jointVals.clear();
    let maxDef = 0;
    for (const n of nodes) {
      const ux = u[3 * n.idx], uy = u[3 * n.idx + 1];
      const uu = Math.hypot(ux, uy);
      maxDef = Math.max(maxDef, uu);
      this.jointVals.set(n.id, { ux, uy, u: uu, rx: react[3 * n.idx], ry: react[3 * n.idx + 1], rm: react[3 * n.idx + 2] });
    }

    // snapshot
    const parts: Record<string, ItemState> = {};
    for (const p of scene.parts) {
      const jv = this.jointVals.get(p.id);
      if (jv) parts[p.id] = { status: "ok", values: { ux: jv.ux, uy: jv.uy, u: jv.u, rx: jv.rx, ry: jv.ry, rm: jv.rm } };
      else parts[p.id] = { status: "ok", values: {} };
    }
    for (const c of scene.connections) {
      if (c.kind !== "mate") continue;
      const j = [c.a.part, c.b.part].find((id) => this.jointVals.has(id));
      const o = [c.a.part, c.b.part].find((id) => id !== j);
      const op = o ? partById.get(o) : undefined;
      if (j && op && o && op.type === "support") {
        const jv = this.jointVals.get(j)!;
        parts[o].values = { rx: jv.rx, ry: jv.ry, rm: jv.rm };
      }
    }
    const connections: Record<string, ItemState> = {};
    for (const c of scene.connections) {
      const r = this.results.get(c.id);
      if (r) connections[c.id] = { status: r.status, values: { force: r.force, stress: r.stress, strain: r.strain, utilization: r.utilization, buckling: r.buckling, length: r.length, shear: r.shear, moment: r.moment } };
      else connections[c.id] = { status: "ok", values: {} };
    }

    const notes: string[] = [];
    if (!anySupport) notes.push("No supports");
    if (!anyLoad) notes.push("No loads");
    for (const n of nodes) if (n.nMembers === 0) notes.push(`Joint ${nm(partById.get(n.id), n.id)} is not connected`);
    if (!stable) notes.push("Structure is a mechanism (unstable)");

    const pure = members.length > 0 && members.every((m) => m.pinned);
    const connectedJ = nodes.filter((n) => n.nMembers > 0).length;
    let rCount = 0;
    for (const n of nodes) if (n.nMembers > 0) rCount += (n.supFix[0] ? 1 : 0) + (n.supFix[1] ? 1 : 0);
    void nConstraints;

    this.cache = {
      t: this.t, fault: this.faultFlag, parts, connections,
      globals: {
        maxStressMPa: maxStress / 1e6, maxUtilization: maxUtil, maxDeflectionMm: maxDef * 1000,
        determinacy: pure ? members.length + rCount - 2 * connectedJ : NaN,
        stable: stable ? 1 : 0, totalLoadN: totalLoad,
      },
      notes,
    };
  }

  /** Local/global stiffness, transform, and consistent load vector for one member. */
  private elementMatrices(m: Member) {
    const { L, c, s, A, E } = m;
    const I = m.pinned ? 0 : m.I;
    const a = E * A / L, b12 = 12 * E * I / (L * L * L), b6 = 6 * E * I / (L * L), c4 = 4 * E * I / L, c2 = 2 * E * I / L;
    const kl = [
      a, 0, 0, -a, 0, 0,
      0, b12, b6, 0, -b12, b6,
      0, b6, c4, 0, -b6, c2,
      -a, 0, 0, a, 0, 0,
      0, -b12, -b6, 0, b12, -b6,
      0, b6, c2, 0, -b6, c4,
    ];
    const T = new Array<number>(36).fill(0);
    for (const o of [0, 3]) {
      T[(o) * 6 + o] = c; T[o * 6 + o + 1] = s;
      T[(o + 1) * 6 + o] = -s; T[(o + 1) * 6 + o + 1] = c;
      T[(o + 2) * 6 + o + 2] = 1;
    }
    // kg = T^T kl T
    const tmp = new Array<number>(36).fill(0);
    for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) { let v = 0; for (let k = 0; k < 6; k++) v += kl[i * 6 + k] * T[k * 6 + j]; tmp[i * 6 + j] = v; }
    const kg = new Array<number>(36).fill(0);
    for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) { let v = 0; for (let k = 0; k < 6; k++) v += T[k * 6 + i] * tmp[k * 6 + j]; kg[i * 6 + j] = v; }
    const qx = -m.w * s, qy = -m.w * c;
    const feq = m.w ? [qx * L / 2, qy * L / 2, qy * L * L / 12, qx * L / 2, qy * L / 2, -qy * L * L / 12] : [0, 0, 0, 0, 0, 0];
    const fg = new Array<number>(6).fill(0);
    for (let i = 0; i < 6; i++) for (let k = 0; k < 6; k++) fg[i] += T[k * 6 + i] * feq[k];
    return { kl, kg, T, feq, fg };
  }

  /** Gaussian elimination with partial pivoting. Returns null when singular. */
  private gauss(A: Float64Array, b: Float64Array, n: number): Float64Array | null {
    const scale = new Float64Array(n);
    for (let i = 0; i < n; i++) scale[i] = Math.abs(A[i * n + i]) || 1;
    const maxScale = Math.max(...Array.from(scale));
    for (let k = 0; k < n; k++) {
      let p = k, best = Math.abs(A[k * n + k]);
      for (let r = k + 1; r < n; r++) { const v = Math.abs(A[r * n + k]); if (v > best) { best = v; p = r; } }
      if (!(best > 1e-9 * Math.min(scale[k], maxScale))) return null;
      if (p !== k) {
        for (let c = 0; c < n; c++) { const t = A[k * n + c]; A[k * n + c] = A[p * n + c]; A[p * n + c] = t; }
        const t = b[k]; b[k] = b[p]; b[p] = t;
      }
      const piv = A[k * n + k];
      for (let r = k + 1; r < n; r++) {
        const f = A[r * n + k] / piv;
        if (f === 0) continue;
        for (let c = k; c < n; c++) A[r * n + c] -= f * A[k * n + c];
        b[r] -= f * b[k];
      }
    }
    const x = new Float64Array(n);
    for (let i = n - 1; i >= 0; i--) {
      let s = b[i];
      for (let c = i + 1; c < n; c++) s -= A[i * n + c] * x[c];
      x[i] = s / A[i * n + i];
    }
    return x;
  }
}
