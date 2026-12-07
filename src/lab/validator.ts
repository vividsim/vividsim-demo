import { ComponentSpec, type ComponentSpecT } from "./specSchema";
import type { LabType } from "./types";

/** Behaviour model types each engine understands. Keep in sync with src/engines. */
export const SUPPORTED_MODELS: Record<LabType, string[]> = {
  electronics: [
    "resistor", "capacitor", "electrolytic", "inductor", "led", "diode", "battery", "dc-source",
    "switch", "potentiometer", "ground", "function-gen", "bulb", "zener",
    // instruments
    "multimeter", "ammeter", "voltmeter", "oscilloscope", "logic-probe",
  ],
  structural: ["joint", "member-truss", "member-beam", "support", "load", "strain-gauge", "load-cell", "displacement-probe"],
  mechanical: [
    "motor", "gear", "shaft", "pulley", "flywheel", "load-torque", "bearing", "spring-mass",
    "crank-slider", "tachometer", "torque-meter", "force-gauge",
  ],
};

export interface ValidationIssue { path: string; message: string; fixed?: boolean }
export interface ValidationResult {
  ok: boolean;
  spec?: ComponentSpecT;
  issues: ValidationIssue[];
  /** Human-readable checklist for the learner (see "Generating a component" screen). */
  checks: { label: string; ok: boolean; note?: string }[];
}

const RANGE: Record<string, { maxDim: number }> = { default: { maxDim: 400 } };

/**
 * Validates and, where it is safe, repairs a spec. Returns the (possibly repaired)
 * spec only if every check passes.
 */
export function validateSpec(input: unknown, opts: { labType?: LabType } = {}): ValidationResult {
  const issues: ValidationIssue[] = [];
  const checks: ValidationResult["checks"] = [];

  const parsed = ComponentSpec.safeParse(input);
  if (!parsed.success) {
    for (const i of parsed.error.issues) issues.push({ path: i.path.join("."), message: i.message });
    checks.push({ label: "Understood the request", ok: true });
    checks.push({ label: "Spec matches the schema", ok: false, note: `${issues.length} problem${issues.length === 1 ? "" : "s"}` });
    return { ok: false, issues, checks };
  }
  const spec = structuredClone(parsed.data) as ComponentSpecT;
  checks.push({ label: "Understood the request", ok: true });
  checks.push({ label: "Spec matches the schema", ok: true });

  if (opts.labType && spec.labType !== opts.labType) {
    issues.push({ path: "labType", message: `Spec is for ${spec.labType} but this lab is ${opts.labType}` });
  }

  // Geometry: dimensions in range, pins sit on / near a part.
  let fixed = 0;
  const geomIssues: ValidationIssue[] = [];
  for (const [i, p] of spec.parts.entries()) {
    const dims = [p.radius, p.height, p.tube, ...(p.size ?? [])].filter((d): d is number => typeof d === "number");
    if (dims.some((d) => d > RANGE.default.maxDim)) geomIssues.push({ path: `parts.${i}`, message: `${p.name}: dimension over ${RANGE.default.maxDim} mm` });
    if (p.shape === "cylinder" && (!p.radius || !p.height)) geomIssues.push({ path: `parts.${i}`, message: `${p.name}: cylinder needs radius and height` });
    if (p.shape === "sphere" && !p.radius) geomIssues.push({ path: `parts.${i}`, message: `${p.name}: sphere needs radius` });
    if ((p.shape === "box" || p.shape === "plate") && !p.size) geomIssues.push({ path: `parts.${i}`, message: `${p.name}: ${p.shape} needs size` });
    if (p.shape === "lathe" && !p.profile) geomIssues.push({ path: `parts.${i}`, message: `${p.name}: lathe needs profile` });
    if (p.shape === "gear" && (!p.radius || !p.teeth)) geomIssues.push({ path: `parts.${i}`, message: `${p.name}: gear needs radius and teeth` });
    if (p.shape === "cone" && (!p.radius || !p.height)) geomIssues.push({ path: `parts.${i}`, message: `${p.name}: cone needs radius and height` });
    if (p.shape === "torus" && (!p.radius || !p.tube)) geomIssues.push({ path: `parts.${i}`, message: `${p.name}: torus needs radius and tube` });
  }

  // Bounding box of the shapes, used to snap stray pins back onto the part.
  const extent = Math.max(
    10,
    ...spec.parts.map((p) => Math.max(p.radius ?? 0, p.height ?? 0, ...(p.size ?? [0]), Math.hypot(...p.at)))
  ) * 1.6;
  for (const [i, pin] of spec.pins.entries()) {
    const d = Math.hypot(...pin.at);
    if (d > extent) {
      const k = extent / d;
      pin.at = [pin.at[0] * k, pin.at[1] * k, pin.at[2] * k];
      fixed++;
      issues.push({ path: `pins.${i}`, message: `Pin ${pin.name} was outside the part and was moved onto it`, fixed: true });
    }
  }
  const names = spec.pins.map((p) => p.name);
  if (new Set(names).size !== names.length) geomIssues.push({ path: "pins", message: "Pin names must be unique" });
  checks.push({
    label: "Parts and pins line up",
    ok: geomIssues.length === 0,
    note: fixed ? `${fixed} fixed` : undefined,
  });
  issues.push(...geomIssues);

  // Behaviour: model type exists in this lab type's engine; parameters in range.
  const supported = SUPPORTED_MODELS[spec.labType];
  const modelOk = supported.includes(spec.model.type);
  if (!modelOk) issues.push({ path: "model.type", message: `Behaviour "${spec.model.type}" is not supported in ${spec.labType} labs. Supported: ${supported.join(", ")}` });
  for (const [k, v] of Object.entries(spec.model)) {
    if (typeof v === "number" && !Number.isFinite(v)) issues.push({ path: `model.${k}`, message: "Parameter must be finite" });
  }
  const m = spec.model as Record<string, number | string | boolean>;
  const positive = ["resistance", "capacitance", "inductance", "maxVoltage", "ratedPowerW", "teeth", "module", "ratedCurrentA", "stiffness", "mass"];
  for (const k of positive) {
    if (k in m && typeof m[k] === "number" && (m[k] as number) <= 0) issues.push({ path: `model.${k}`, message: `${k} must be positive` });
  }
  for (const e of spec.editable) {
    if (e.min >= e.max) issues.push({ path: `editable.${e.key}`, message: "min must be below max" });
  }
  const pinCountRule: Record<string, number> = {
    resistor: 2, capacitor: 2, electrolytic: 2, inductor: 2, led: 2, diode: 2, zener: 2, battery: 2, "dc-source": 2,
    switch: 2, potentiometer: 3, ground: 1, bulb: 2,
  };
  const need = pinCountRule[spec.model.type];
  if (spec.labType === "electronics" && spec.kind === "component" && need && spec.pins.length !== need) {
    issues.push({ path: "pins", message: `${spec.model.type} needs exactly ${need} pins (has ${spec.pins.length})` });
  }
  checks.push({ label: "Behaviour model supported", ok: modelOk, note: modelOk ? spec.model.type : undefined });

  const blocking = issues.filter((i) => !i.fixed);
  return { ok: blocking.length === 0, spec: blocking.length === 0 ? spec : undefined, issues, checks };
}
