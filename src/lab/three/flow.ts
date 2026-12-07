import type { Scene, Snapshot } from "../types";

/**
 * Per-wire current for the electronics flow overlay. Engines report part currents, not wire currents,
 * so we recover them: each part pin is a source/sink of current into the wire network (KCL), and for each
 * connected group of wires we spread it along a spanning tree. Loops of ideal wires carry no extra current.
 * Result: connId -> current in amperes, positive when flowing from conn.a to conn.b.
 */
export function wireCurrents(scene: Scene, snap: Snapshot | null): Record<string, number> {
  const out: Record<string, number> = {};
  if (!snap) return out;
  const key = (p: { part: string; pin: string }) => `${p.part}.${p.pin}`;
  const inject = new Map<string, number>(); // current supplied into the wire network at this pin
  const add = (k: string, v: number) => inject.set(k, (inject.get(k) ?? 0) + v);
  for (const part of scene.parts) {
    const v = snap.parts[part.id]?.values;
    if (!v) continue;
    const i = v.i ?? 0;
    switch (part.type) {
      case "battery": case "dc-source": case "function-gen": add(`${part.id}.+`, i); add(`${part.id}.-`, -i); break;
      case "led": case "diode": case "zener": add(`${part.id}.A`, -i); add(`${part.id}.K`, i); break;
      case "electrolytic": add(`${part.id}.+`, -i); add(`${part.id}.-`, i); break;
      case "potentiometer": add(`${part.id}.a`, -(v.i_aw ?? 0)); add(`${part.id}.w`, (v.i_aw ?? 0) - (v.i_wb ?? 0)); add(`${part.id}.b`, v.i_wb ?? 0); break;
      case "resistor": case "capacitor": case "inductor": case "switch": case "bulb": add(`${part.id}.a`, -i); add(`${part.id}.b`, i); break;
      default: break;
    }
  }
  const adj = new Map<string, { to: string; id: string; fwd: boolean }[]>();
  for (const c of scene.connections) {
    if (c.kind !== "wire") continue;
    const a = key(c.a), b = key(c.b);
    if (!adj.has(a)) adj.set(a, []);
    if (!adj.has(b)) adj.set(b, []);
    adj.get(a)!.push({ to: b, id: c.id, fwd: true });
    adj.get(b)!.push({ to: a, id: c.id, fwd: false });
    out[c.id] = 0;
  }
  const seen = new Set<string>();
  for (const root of adj.keys()) {
    if (seen.has(root)) continue;
    const order: string[] = [];
    const parent = new Map<string, { from: string; id: string; fwd: boolean }>();
    const stack = [root];
    seen.add(root);
    while (stack.length) {
      const n = stack.pop()!;
      order.push(n);
      for (const e of adj.get(n) ?? []) {
        if (seen.has(e.to)) continue;
        seen.add(e.to);
        parent.set(e.to, { from: n, id: e.id, fwd: e.fwd });
        stack.push(e.to);
      }
    }
    const sum = new Map<string, number>();
    for (const n of order) sum.set(n, inject.get(n) ?? 0);
    for (let k = order.length - 1; k > 0; k--) {
      const n = order[k];
      const p = parent.get(n);
      if (!p) continue;
      const s = sum.get(n) ?? 0; // current leaving subtree n toward its parent
      // edge was stored from parent's perspective: fwd means parent is conn.a and n is conn.b
      out[p.id] = p.fwd ? -s : s; // conn.a -> conn.b positive
      sum.set(p.from, (sum.get(p.from) ?? 0) + s);
    }
  }
  return out;
}
