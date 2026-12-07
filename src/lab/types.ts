/**
 * Shared lab contracts. The Scene is the single source of truth: the renderer,
 * simulation, goals, undo history, autosave and AI tutor all read from it.
 * Everything here is plain JSON so it can be stored in Postgres (jsonb),
 * sent to a Web Worker and sent to the tutor.
 */

export type LabType = "electronics" | "structural" | "mechanical";
export type LabMode = "guided" | "goal" | "sandbox";
export const LAB_TYPES: LabType[] = ["electronics", "structural", "mechanical"];

export type ParamValue = number | string | boolean;
export type Params = Record<string, ParamValue>;

export interface PinRef { part: string; pin: string }

/** A placed part. `spec` is the component slug/id; `type` is the behaviour model type (e.g. "resistor"). */
export interface Part {
  id: string;
  spec: string;
  type: string;
  /** World position in scene units (millimetres). y is up. Electronics/structural/mechanical all use x,z (bench plane) or x,y (structural plane, z=0). */
  pos: [number, number, number];
  /** Rotation in degrees about the vertical axis (electronics/mechanical) or the z axis (structural). */
  rot: number;
  params: Params;
  label?: string;
}

/** A link between two pins: electrical wire, structural member, mechanical mate/shaft/belt. */
export interface Connection {
  id: string;
  kind: "wire" | "member" | "mate" | "shaft" | "belt";
  a: PinRef;
  b: PinRef;
  /** Optional spec (e.g. the member section/material). */
  spec?: string;
  params: Params;
}

export interface Scene {
  labType: LabType;
  parts: Part[];
  connections: Connection[];
}

export const emptyScene = (labType: LabType): Scene => ({ labType, parts: [], connections: [] });

/* ------------------------------------------------------------------ */
/* Undoable commands                                                    */
/* ------------------------------------------------------------------ */
export type Command =
  | { t: "add_part"; part: Part }
  | { t: "remove_part"; part: Part; connections: Connection[] }
  | { t: "move_part"; id: string; from: [number, number, number]; to: [number, number, number] }
  | { t: "rotate_part"; id: string; from: number; to: number }
  | { t: "set_param"; id: string; key: string; from: ParamValue | null; to: ParamValue | null }
  | { t: "add_conn"; conn: Connection }
  | { t: "remove_conn"; conn: Connection }
  | { t: "set_conn_param"; id: string; key: string; from: ParamValue | null; to: ParamValue | null }
  | { t: "batch"; label?: string; cmds: Command[] };

export interface History { past: Command[]; future: Command[] }
export const emptyHistory = (): History => ({ past: [], future: [] });

/* ------------------------------------------------------------------ */
/* Engines                                                              */
/* ------------------------------------------------------------------ */
export type Severity = "info" | "warn" | "limit" | "fault";

export interface EngineEvent {
  severity: Severity;
  /** Stable key for dedupe, e.g. "led1:over-current". The UI and tutor never repeat a dismissed cause. */
  cause: string;
  partId?: string;
  connId?: string;
  message: string;
  value?: number;
  limit?: number;
  unit?: string;
  t: number;
}

export type PartStatus = "ok" | "warn" | "fault";

export interface ItemState {
  status: PartStatus;
  /** Model-specific values in SI units. See each engine's header for the keys. */
  values: Record<string, number>;
}

export interface Snapshot {
  t: number;
  /** True when the run is halted by a fault. */
  fault: boolean;
  parts: Record<string, ItemState>;
  connections: Record<string, ItemState>;
  /** Scene-wide values, e.g. { supplyV: 9, totalPowerW: 0.2, maxStressMPa: 80 }. */
  globals: Record<string, number>;
  /** Per-node electrical potentials or similar; optional, used for overlays. */
  nodes?: Record<string, number>;
  /** Warnings about the scene itself (floating pins, unstable structure...). */
  notes: string[];
}

export type ProbeKind =
  | "voltage"       // electronics: potential difference a -> b (V)
  | "current"       // electronics: current through `part` (A)
  | "resistance"    // electronics: resistance between a and b (ohm), computed from the netlist when the circuit is unpowered
  | "force"         // structural: axial force in member connection `conn` (N)
  | "stress"        // structural: axial stress in `conn` (Pa)
  | "displacement"  // structural: displacement magnitude at joint `part` (m)
  | "reaction"      // structural: reaction magnitude at support joint `part` (N)
  | "rpm"           // mechanical: rotational speed of `part`
  | "torque"        // mechanical: torque on `part` (N*m)
  | "position";     // mechanical: translational position of `part` (m)

export interface ProbeRequest {
  id: string;
  kind: ProbeKind;
  a?: PinRef;
  b?: PinRef;
  part?: string;
  conn?: string;
}

export type SceneChange =
  | { type: "add_part"; part: Part }
  | { type: "remove_part"; id: string }
  | { type: "update_part"; part: Part }
  | { type: "add_conn"; conn: Connection }
  | { type: "remove_conn"; id: string }
  | { type: "update_conn"; conn: Connection };

/**
 * Every lab type implements this. Engines are deterministic, run in a Web Worker
 * and never touch the DOM.
 */
export interface Engine {
  readonly labType: LabType;
  init(scene: Scene): void;
  /** Advance simulation time by dt seconds (engines substep internally). */
  step(dt: number): void;
  /** Values at probe points. Unknown/unconnected probes return NaN. */
  readings(requests: ProbeRequest[]): Record<string, number>;
  /** Drain events raised since the last call. */
  events(): EngineEvent[];
  /** Apply a scene edit while running (or paused). */
  apply(change: SceneChange): void;
  /** Current state for rendering, live readouts and goal checks. */
  snapshot(): Snapshot;
  /** Back to t=0 with the same scene; clears faults. */
  reset(): void;
}

/* Messages between the main thread and the simulation worker. */
export type WorkerIn =
  | { t: "init"; scene: Scene }
  | { t: "step"; dt: number }
  | { t: "apply"; change: SceneChange }
  | { t: "probe"; requests: ProbeRequest[]; token: number }
  | { t: "reset" };

export type WorkerOut =
  | { t: "state"; snapshot: Snapshot; events: EngineEvent[] }
  | { t: "probe"; token: number; values: Record<string, number> }
  | { t: "error"; message: string };

/* ------------------------------------------------------------------ */
/* Goals and steps (data, not code)                                     */
/* ------------------------------------------------------------------ */
export type Op = "<" | "<=" | ">" | ">=" | "==" | "!=" | "between";

/** Which parts a check applies to: a specific id, or every part with a model type. */
export interface PartSelector { id?: string; model?: string; spec?: string }

export type GoalCheck =
  | { type: "part-count"; select: PartSelector; op: Op; value: number; value2?: number }
  | { type: "connected"; a: PartSelector; b: PartSelector; /** true if a path of connections joins them */ }
  | { type: "series"; a: PartSelector; b: PartSelector }
  | { type: "state"; select: PartSelector; key: string; op: Op; value: number; value2?: number; /** "any" | "all" when several parts match. default "all" */ quantifier?: "any" | "all" }
  | { type: "global"; key: string; op: Op; value: number; value2?: number }
  | { type: "param"; select: PartSelector; key: string; op: Op; value: number | string | boolean; value2?: number }
  | { type: "readings-logged"; count: number; kind?: ProbeKind }
  | { type: "running" }
  | { type: "no-fault" }
  | { type: "all"; checks: GoalCheck[] }
  | { type: "any"; checks: GoalCheck[] };

export interface Goal {
  id: string;
  label: string;
  check: GoalCheck;
  /** Optional hint the tutor may use. */
  hint?: string;
}

export interface Step {
  id: string;
  instruction: string;
  why?: string;
  /** Step completes when this state check is true. */
  check: GoalCheck;
  /** What the learner may do during this step (Guided mode locks the rest). */
  allow?: { parts?: string[]; tools?: Array<"select" | "wire" | "probe" | "parts">; };
  /** Where the next valid placement is highlighted, in scene coordinates. */
  target?: { pos: [number, number, number]; spec?: string };
}

export interface Reading {
  id: string;
  kind: ProbeKind;
  /** Human label e.g. "Across R1". */
  point: string;
  a?: PinRef; b?: PinRef; part?: string; conn?: string;
  value: number;
  unit: string;
  t: number;
}

export interface EvalContext {
  scene: Scene;
  snapshot: Snapshot | null;
  readings: Reading[];
  running: boolean;
}

export interface Evaluated { id: string; ok: boolean; /** Short text shown on failure, e.g. "32 mA". */ detail?: string }

export interface LabTemplate {
  labType: LabType;
  startScene: Scene;
  goals: Goal[];
  steps: Step[];
  allowedParts: string[];
}
