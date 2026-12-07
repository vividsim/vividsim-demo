import type { EvalContext, Evaluated, Goal, GoalCheck, Op, PartSelector, PinRef, Scene, Step } from "./types";

function cmp(a: number, op: Op, b: number, b2?: number): boolean {
  switch (op) {
    case "<": return a < b;
    case "<=": return a <= b + 1e-12;
    case ">": return a > b;
    case ">=": return a >= b - 1e-12;
    case "==": return Math.abs(a - b) <= Math.max(1e-9, Math.abs(b) * 1e-6);
    case "!=": return Math.abs(a - b) > Math.max(1e-9, Math.abs(b) * 1e-6);
    case "between": return a >= Math.min(b, b2 ?? b) && a <= Math.max(b, b2 ?? b);
  }
}

export function select(scene: Scene, s: PartSelector) {
  return scene.parts.filter(
    (p) => (!s.id || p.id === s.id) && (!s.model || p.type === s.model) && (!s.spec || p.spec === s.spec)
  );
}

/** Union-find over connections. Pins on the same part are NOT merged (a resistor is not a wire). */
function reachable(scene: Scene, from: Set<string>, to: Set<string>): boolean {
  const adj = new Map<string, Set<string>>();
  const link = (a: string, b: string) => {
    if (!adj.has(a)) adj.set(a, new Set());
    if (!adj.has(b)) adj.set(b, new Set());
    adj.get(a)!.add(b); adj.get(b)!.add(a);
  };
  const key = (p: PinRef) => `${p.part}.${p.pin}`;
  for (const c of scene.connections) link(key(c.a), key(c.b));
  const seen = new Set<string>();
  const queue: string[] = [];
  for (const part of from) for (const k of adj.keys()) if (k.startsWith(part + ".")) { queue.push(k); seen.add(k); }
  while (queue.length) {
    const k = queue.pop()!;
    if ([...to].some((t) => k.startsWith(t + "."))) return true;
    for (const n of adj.get(k) ?? []) if (!seen.has(n)) { seen.add(n); queue.push(n); }
  }
  return false;
}

function evalCheck(c: GoalCheck, ctx: EvalContext): { ok: boolean; detail?: string } {
  const { scene, snapshot } = ctx;
  switch (c.type) {
    case "part-count": {
      const n = select(scene, c.select).length;
      return { ok: cmp(n, c.op, c.value, c.value2), detail: String(n) };
    }
    case "connected": {
      const a = new Set(select(scene, c.a).map((p) => p.id));
      const b = new Set(select(scene, c.b).map((p) => p.id));
      return { ok: a.size > 0 && b.size > 0 && reachable(scene, a, b) };
    }
    case "series": {
      // Two parts are in series when they share a node that no third part's pin touches.
      const a = select(scene, c.a), b = select(scene, c.b);
      if (!a.length || !b.length) return { ok: false };
      const nodeOf = new Map<string, number>();
      let n = 0;
      const find = (k: string): number => { if (!nodeOf.has(k)) nodeOf.set(k, n++); return nodeOf.get(k)!; };
      const parent: number[] = [];
      const root = (i: number): number => (parent[i] === undefined || parent[i] === i ? (parent[i] = i) : (parent[i] = root(parent[i])));
      const key = (p: PinRef) => `${p.part}.${p.pin}`;
      for (const cn of scene.connections) {
        const x = root(find(key(cn.a))), y = root(find(key(cn.b)));
        if (x !== y) parent[x] = y;
      }
      const pinsOf = (id: string) => {
        const set = new Set<number>();
        for (const cn of scene.connections) {
          if (cn.a.part === id) set.add(root(find(key(cn.a))));
          if (cn.b.part === id) set.add(root(find(key(cn.b))));
        }
        return set;
      };
      const touchCount = (node: number) => {
        const parts = new Set<string>();
        for (const cn of scene.connections) {
          if (root(find(key(cn.a))) === node) parts.add(cn.a.part);
          if (root(find(key(cn.b))) === node) parts.add(cn.b.part);
        }
        return parts.size;
      };
      for (const pa of a) for (const pb of b) {
        if (pa.id === pb.id) continue;
        const A = pinsOf(pa.id), B = pinsOf(pb.id);
        for (const node of A) if (B.has(node) && touchCount(node) === 2) return { ok: true };
      }
      return { ok: false };
    }
    case "state": {
      if (!snapshot) return { ok: false };
      const parts = select(scene, c.select);
      if (!parts.length) return { ok: false };
      const vals = parts.map((p) => snapshot.parts[p.id]?.values[c.key]);
      if (vals.some((v) => v === undefined || Number.isNaN(v))) return { ok: false };
      const oks = (vals as number[]).map((v) => cmp(v, c.op, c.value, c.value2));
      const ok = (c.quantifier ?? "all") === "any" ? oks.some(Boolean) : oks.every(Boolean);
      return { ok, detail: String(vals[0]) };
    }
    case "global": {
      const v = snapshot?.globals[c.key];
      if (v === undefined || Number.isNaN(v)) return { ok: false };
      return { ok: cmp(v, c.op, c.value, c.value2), detail: String(v) };
    }
    case "param": {
      const parts = select(scene, c.select);
      if (!parts.length) return { ok: false };
      return {
        ok: parts.every((p) => {
          const v = p.params[c.key];
          if (typeof c.value === "number" && typeof v === "number") return cmp(v, c.op, c.value, c.value2);
          return c.op === "!=" ? v !== c.value : v === c.value;
        }),
      };
    }
    case "readings-logged": {
      const n = ctx.readings.filter((r) => !c.kind || r.kind === c.kind).length;
      return { ok: n >= c.count, detail: `${n}/${c.count}` };
    }
    case "running": return { ok: ctx.running };
    case "no-fault": return { ok: !!snapshot && !snapshot.fault };
    case "all": {
      const rs = c.checks.map((x) => evalCheck(x, ctx));
      return { ok: rs.every((r) => r.ok), detail: rs.find((r) => !r.ok)?.detail };
    }
    case "any": {
      const rs = c.checks.map((x) => evalCheck(x, ctx));
      return { ok: rs.some((r) => r.ok), detail: rs[0]?.detail };
    }
  }
}

/** Goals are checked from state, never from click order. */
export function evaluateGoals(goals: Goal[], ctx: EvalContext): Evaluated[] {
  return goals.map((g) => {
    const r = evalCheck(g.check, ctx);
    return { id: g.id, ok: r.ok, detail: r.ok ? undefined : r.detail };
  });
}

export function evaluateSteps(steps: Step[], ctx: EvalContext): { done: boolean[]; current: number } {
  const done = steps.map((s) => evalCheck(s.check, ctx).ok);
  let current = done.findIndex((d) => !d);
  if (current === -1) current = steps.length;
  return { done, current };
}
