import type { EditableT, ComponentSpecT } from "@/lab/specSchema";
import type { LabType } from "@/lab/types";

const E6 = [1.0, 1.5, 2.2, 3.3, 4.7, 6.8];
const E12 = [1.0, 1.2, 1.5, 1.8, 2.2, 2.7, 3.3, 3.9, 4.7, 5.6, 6.8, 8.2];
const E24 = [1.0, 1.1, 1.2, 1.3, 1.5, 1.6, 1.8, 2.0, 2.2, 2.4, 2.7, 3.0, 3.3, 3.6, 3.9, 4.3, 4.7, 5.1, 5.6, 6.2, 6.8, 7.5, 8.2, 9.1];
const SERIES = { E6, E12, E24 } as const;

/** Snap a value to the nearest value of an E-series (across decades). */
export function snapSeries(v: number, series: "E6" | "E12" | "E24" | "none"): number {
  if (series === "none" || !(v > 0)) return v;
  const list = SERIES[series];
  const dec = Math.floor(Math.log10(v));
  let best = v, bd = Infinity;
  for (const d of [dec - 1, dec, dec + 1]) for (const m of list) { const c = m * 10 ** d; const e = Math.abs(Math.log(c / v)); if (e < bd) { bd = e; best = c; } }
  return Number(best.toPrecision(6));
}

/** Map slider position 0..1 <-> value (log scale for values that span decades). */
export function posToValue(pos: number, e: Pick<EditableT, "min" | "max" | "log" | "series" | "step">): number {
  const p = Math.min(1, Math.max(0, pos));
  let v = e.log && e.min > 0 ? e.min * (e.max / e.min) ** p : e.min + (e.max - e.min) * p;
  if (e.series !== "none") v = snapSeries(v, e.series);
  else if (e.step) v = Math.round(v / e.step) * e.step;
  return Math.min(e.max, Math.max(e.min, v));
}
export function valueToPos(v: number, e: Pick<EditableT, "min" | "max" | "log">): number {
  const c = Math.min(e.max, Math.max(e.min, v));
  return e.log && e.min > 0 ? Math.log(c / e.min) / Math.log(e.max / e.min) : (c - e.min) / (e.max - e.min || 1);
}

export function formatValue(v: number, unit: string, scale = 1): string {
  let x = v * scale;
  if (Math.abs(x) < 1e-9) x = 0;
  const a = Math.abs(x);
  const s = a >= 1e6 ? `${+(x / 1e6).toPrecision(3)}M` : a >= 1e3 ? `${+(x / 1e3).toPrecision(3)}k` : `${+x.toPrecision(3)}`;
  return `${s} ${unit}`.trim();
}

export const FILTERS: Record<LabType, { id: string; label: string; match: (s: ComponentSpecT) => boolean }[]> = {
  electronics: [
    { id: "all", label: "All", match: () => true },
    { id: "sources", label: "Sources", match: (s) => ["battery", "dc-source", "function-gen", "ground"].includes(s.model.type) },
    { id: "passive", label: "Passive", match: (s) => ["resistor", "capacitor", "electrolytic", "inductor", "potentiometer", "switch"].includes(s.model.type) },
    { id: "semi", label: "Semiconductor", match: (s) => ["led", "diode", "zener", "bulb"].includes(s.model.type) },
  ],
  structural: [
    { id: "all", label: "All", match: () => true },
    { id: "joints", label: "Joints & members", match: (s) => ["joint", "member-truss", "member-beam"].includes(s.model.type) },
    { id: "supports", label: "Supports", match: (s) => s.model.type === "support" },
    { id: "loads", label: "Loads", match: (s) => s.model.type === "load" },
  ],
  mechanical: [
    { id: "all", label: "All", match: () => true },
    { id: "drives", label: "Drives", match: (s) => ["motor", "pulley"].includes(s.model.type) },
    { id: "gears", label: "Gears & shafts", match: (s) => ["gear", "shaft", "bearing"].includes(s.model.type) },
    { id: "loads", label: "Loads & motion", match: (s) => ["flywheel", "load-torque", "crank-slider", "spring-mass"].includes(s.model.type) },
  ],
};

/** Why a part is locked in strict Guided mode, or null when it may be used. */
export function lockReason(opts: { mode: string; specId: string; allowedParts?: string[]; stepAllow?: string[] }): string | null {
  if (opts.mode !== "guided") return null;
  const allow = opts.stepAllow ?? opts.allowedParts;
  if (!allow || !allow.length) return null;
  return allow.includes(opts.specId) ? null : "Locked: this step doesn't use this part yet.";
}
