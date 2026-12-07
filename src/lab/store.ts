"use client";
/**
 * The lab's client store. ONE scene object + ONE history are the source of truth.
 * The 3D stage, the simulation, goals, undo, autosave and the tutor all read from here.
 *
 * Rules (from the design doc):
 *  - Every scene change goes through `commit(cmd)` (undoable). Camera, view toggles, run state and
 *    logged readings are NOT undoable and never enter history.
 *  - Dragging does not commit: the stage moves the mesh itself and calls `commit(move_part)` on release.
 *  - Goals are checked from state (scene + latest snapshot + readings) via `evaluate()`.
 */
import { create } from "zustand";
import type {
  Command, Connection, EngineEvent, Evaluated, History, LabMode, LabTemplate, LabType, Part, Reading, Scene, Snapshot,
} from "./types";
import { emptyHistory, emptyScene } from "./types";
import type { ComponentSpecT } from "./specSchema";
import { newId, nextLabel, redo as redoFn, removePartCommand, run as runCmd, undo as undoFn } from "./commands";
import { evaluateGoals, evaluateSteps } from "./goals";

export type RunState = "editing" | "running" | "paused" | "fault" | "complete";
export type Tool = "select" | "wire" | "probe";
export type View = "bench" | "top" | "exploded";
export type Panel = null | "parts" | "inspector" | "readings" | "tutor" | "course" | "mode" | "learn" | "generate" | "report";
export type SaveState = "saved" | "saving" | "offline" | "error";

export interface CourseInfo { courseTitle: string; topicTitle: string; topicId: string; curriculumTitle?: string }

export interface TutorInsight { id: string; cause: string; text: string; partIds: string[]; at: number }

/** The engine runs in a worker; `runtime` (useLabRuntime) bridges it. The store only holds what the UI needs. */
export interface LabState {
  /* identity */
  sceneId: string | null;
  labType: LabType;
  mode: LabMode;
  title: string;
  course: CourseInfo | null;
  template: LabTemplate | null;
  branchOf: string | null;
  /* scene and history */
  scene: Scene;
  history: History;
  /** Spec cache keyed by spec id. Filled from the database by the lab page / parts drawer. */
  specs: Record<string, ComponentSpecT>;
  /* ui */
  view: View;
  explode: number;           // 0..1 exploded-view slider for a single learned part, or the whole scene in Exploded view
  overlays: { flow: boolean; labels: boolean; stress: boolean };
  tool: Tool;
  panel: Panel;
  hideControls: boolean;
  selection: string[];       // part ids
  selectedConn: string | null;
  learnSpecId: string | null;
  /** Spec the learner is about to place by tapping the stage. */
  placing: string | null;
  /** Last pin/part the Probe tool picked on the stage. Instrument widgets (shell) consume this and clear it. */
  probePick: { part: string; pin?: string; conn?: string } | null;
  /** Transient feedback from the stage (bad wire, snap failure) the shell shows as a one-line message. */
  stageMessage: { text: string; at: number } | null;
  highlights: { partIds: string[]; note?: string; until: number } | null;
  /* simulation (written by useLabRuntime) */
  run: RunState;
  speed: 1 | 2 | 5;
  snapshot: Snapshot | null;
  fault: EngineEvent | null;
  recentEvents: EngineEvent[];
  simTime: number;
  /* learning */
  readings: Reading[];
  goalResults: Evaluated[];
  stepState: { done: boolean[]; current: number };
  completed: boolean;
  actions: string[];          // short human strings for the tutor ("set R1 470 -> 220")
  insight: TutorInsight | null;
  dismissedCauses: string[];
  /* persistence */
  save: SaveState;
  lastSavedAt: number | null;
  dirtyTick: number;          // increments on every committed change; autosave watches it

  /* actions */
  load(p: {
    sceneId: string; labType: LabType; mode: LabMode; title: string; scene?: Scene; history?: History; course?: CourseInfo | null;
    template?: LabTemplate | null; branchOf?: string | null; readings?: Reading[];
  }): void;
  registerSpecs(specs: ComponentSpecT[]): void;
  commit(cmd: Command, label?: string): void;
  undo(): void;
  redo(): void;
  placePart(spec: ComponentSpecT, pos: Part["pos"], rot?: number): string;
  removeSelected(): void;
  duplicateSelected(): void;
  rotateSelected(deg: number): void;
  setParam(partId: string, key: string, value: number | string | boolean): void;
  connect(a: Connection["a"], b: Connection["b"], kind?: Connection["kind"], params?: Connection["params"], spec?: string): string | null;
  disconnect(connId: string): void;
  select(ids: string[]): void;
  setTool(t: Tool): void;
  setPanel(p: Panel): void;
  setView(v: View): void;
  setMode(m: LabMode): void;
  toggleOverlay(k: keyof LabState["overlays"]): void;
  setPlacing(specId: string | null): void;
  setProbePick(p: LabState["probePick"]): void;
  setStageMessage(text: string | null): void;
  highlight(partIds: string[], note?: string, ms?: number): void;
  logReading(r: Omit<Reading, "id" | "t"> & { t?: number }): void;
  deleteReading(id: string): void;
  setSim(p: Partial<Pick<LabState, "run" | "snapshot" | "fault" | "recentEvents" | "simTime" | "speed">>): void;
  pushInsight(i: Omit<TutorInsight, "id" | "at">): void;
  dismissInsight(): void;
  evaluate(): void;
  setSave(s: SaveState): void;
  reset(): void;
}

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));

function describe(cmd: Command, scene: Scene): string {
  const nm = (id: string) => scene.parts.find((p) => p.id === id)?.label ?? id;
  switch (cmd.t) {
    case "add_part": return `added ${cmd.part.label ?? cmd.part.id}`;
    case "remove_part": return `removed ${cmd.part.label ?? cmd.part.id}`;
    case "move_part": return `moved ${nm(cmd.id)}`;
    case "rotate_part": return `rotated ${nm(cmd.id)}`;
    case "set_param": return `set ${nm(cmd.id)} ${cmd.key} ${cmd.from ?? "-"} -> ${cmd.to ?? "-"}`;
    case "add_conn": return `connected ${cmd.conn.a.part}.${cmd.conn.a.pin} to ${cmd.conn.b.part}.${cmd.conn.b.pin}`;
    case "remove_conn": return `disconnected ${cmd.conn.a.part}.${cmd.conn.a.pin} from ${cmd.conn.b.part}.${cmd.conn.b.pin}`;
    case "set_conn_param": return `set connection ${cmd.key} ${cmd.from ?? "-"} -> ${cmd.to ?? "-"}`;
    case "batch": return cmd.label ?? cmd.cmds.map((c) => describe(c, scene)).slice(0, 2).join(", ");
  }
}

const pinsOf = (spec: ComponentSpecT | undefined) => spec?.pins.map((p) => p.name) ?? [];

export const useLab = create<LabState>((set, get) => ({
  sceneId: null, labType: "electronics", mode: "sandbox", title: "Sandbox", course: null, template: null, branchOf: null,
  scene: emptyScene("electronics"), history: emptyHistory(), specs: {},
  view: "bench", explode: 0, overlays: { flow: true, labels: false, stress: true },
  tool: "select", panel: null, hideControls: false, selection: [], selectedConn: null, learnSpecId: null, placing: null, probePick: null, stageMessage: null, highlights: null,
  run: "editing", speed: 1, snapshot: null, fault: null, recentEvents: [], simTime: 0,
  readings: [], goalResults: [], stepState: { done: [], current: 0 }, completed: false, actions: [], insight: null, dismissedCauses: [],
  save: "saved", lastSavedAt: null, dirtyTick: 0,

  load(p) {
    set({
      sceneId: p.sceneId, labType: p.labType, mode: p.mode, title: p.title, course: p.course ?? null, template: p.template ?? null,
      branchOf: p.branchOf ?? null, scene: p.scene ?? emptyScene(p.labType), history: p.history ?? emptyHistory(),
      readings: p.readings ?? [], selection: [], selectedConn: null, panel: null, tool: "select", placing: null, highlights: null,
      run: "editing", snapshot: null, fault: null, recentEvents: [], simTime: 0, completed: false, actions: [],
      insight: null, dismissedCauses: [], save: "saved", dirtyTick: 0, view: "bench", explode: 0,
    });
    get().evaluate();
  },

  registerSpecs(list) {
    set((s) => {
      const specs = { ...s.specs };
      for (const sp of list) specs[sp.id] = sp;
      return { specs };
    });
  },

  commit(cmd, label) {
    const { scene, history } = get();
    const next = runCmd(scene, history, cmd);
    const line = label ?? describe(cmd, scene);
    set((s) => ({
      scene: next.scene, history: next.history, dirtyTick: s.dirtyTick + 1, save: "saving",
      actions: [...s.actions, line].slice(-12),
      // an edit leaves a fault/complete state; the runtime re-initialises the engine from the new scene
      fault: null, run: s.run === "fault" || s.run === "complete" ? "paused" : s.run,
    }));
    get().evaluate();
  },

  undo() {
    const r = undoFn(get().scene, get().history);
    if (!r.cmd) return;
    set((s) => ({ scene: r.scene, history: r.history, dirtyTick: s.dirtyTick + 1, save: "saving", fault: null, run: s.run === "fault" ? "paused" : s.run, actions: [...s.actions, "undo"].slice(-12) }));
    get().evaluate();
  },

  redo() {
    const r = redoFn(get().scene, get().history);
    if (!r.cmd) return;
    set((s) => ({ scene: r.scene, history: r.history, dirtyTick: s.dirtyTick + 1, save: "saving", actions: [...s.actions, "redo"].slice(-12) }));
    get().evaluate();
  },

  placePart(spec, pos, rot = 0) {
    const s = get();
    const prefix = spec.kind === "instrument" ? "M" : (spec.category ?? spec.model.type).slice(0, 1).toUpperCase();
    const { type, ...params } = spec.model;
    const part: Part = {
      id: newId("p"), spec: spec.id, type, pos, rot, params: params as Part["params"],
      label: nextLabel(s.scene, prefix),
    };
    s.registerSpecs([spec]);
    s.commit({ t: "add_part", part });
    set({ selection: [part.id], selectedConn: null });
    return part.id;
  },

  removeSelected() {
    const { selection, scene, selectedConn } = get();
    if (selectedConn) {
      const conn = scene.connections.find((c) => c.id === selectedConn);
      if (conn) get().commit({ t: "remove_conn", conn });
      set({ selectedConn: null });
      return;
    }
    const cmds = selection.map((id) => removePartCommand(scene, id)).filter((c): c is Command => !!c);
    if (!cmds.length) return;
    get().commit(cmds.length === 1 ? cmds[0] : { t: "batch", label: `removed ${cmds.length} parts`, cmds });
    set({ selection: [], panel: get().panel === "inspector" ? null : get().panel });
  },

  duplicateSelected() {
    const { selection, scene } = get();
    const cmds: Command[] = [];
    const ids: string[] = [];
    for (const id of selection) {
      const p = scene.parts.find((x) => x.id === id);
      if (!p) continue;
      const copy: Part = { ...clone(p), id: newId("p"), pos: [p.pos[0] + 20, p.pos[1], p.pos[2] + 20], label: nextLabel(scene, (p.label ?? "P").replace(/\d+$/, "")) };
      cmds.push({ t: "add_part", part: copy });
      ids.push(copy.id);
    }
    if (!cmds.length) return;
    get().commit(cmds.length === 1 ? cmds[0] : { t: "batch", label: "duplicated parts", cmds });
    set({ selection: ids });
  },

  rotateSelected(deg) {
    const { selection, scene } = get();
    const cmds: Command[] = selection.flatMap((id) => {
      const p = scene.parts.find((x) => x.id === id);
      return p ? [{ t: "rotate_part", id, from: p.rot, to: (p.rot + deg + 360) % 360 } as Command] : [];
    });
    if (cmds.length) get().commit(cmds.length === 1 ? cmds[0] : { t: "batch", label: "rotated parts", cmds });
  },

  setParam(partId, key, value) {
    const p = get().scene.parts.find((x) => x.id === partId);
    if (!p) return;
    const from = p.params[key] ?? null;
    if (from === value) return;
    get().commit({ t: "set_param", id: partId, key, from, to: value });
  },

  connect(a, b, kind, params = {}, spec) {
    const { scene, specs, labType } = get();
    if (a.part === b.part && a.pin === b.pin) return null;
    const pa = scene.parts.find((p) => p.id === a.part), pb = scene.parts.find((p) => p.id === b.part);
    if (!pa || !pb) return null;
    if (!pinsOf(specs[pa.spec]).includes(a.pin) || !pinsOf(specs[pb.spec]).includes(b.pin)) return null;
    const dup = scene.connections.some((c) => (c.a.part === a.part && c.a.pin === a.pin && c.b.part === b.part && c.b.pin === b.pin) || (c.a.part === b.part && c.a.pin === b.pin && c.b.part === a.part && c.b.pin === a.pin));
    if (dup) return null;
    const k: Connection["kind"] = kind ?? (labType === "electronics" ? "wire" : labType === "structural" ? "member" : "mate");
    const conn: Connection = { id: newId("c"), kind: k, a, b, params, spec };
    get().commit({ t: "add_conn", conn });
    return conn.id;
  },

  disconnect(connId) {
    const conn = get().scene.connections.find((c) => c.id === connId);
    if (conn) get().commit({ t: "remove_conn", conn });
  },

  select(ids) { set({ selection: ids, selectedConn: null }); },
  setTool(t) { set({ tool: t, placing: null }); },
  setPanel(p) { set((s) => ({ panel: s.panel === p ? null : p })); },
  setView(v) { set({ view: v, explode: v === "exploded" ? 1 : 0 }); },
  setMode(m) { set({ mode: m, panel: null }); get().evaluate(); },
  toggleOverlay(k) { set((s) => ({ overlays: { ...s.overlays, [k]: !s.overlays[k] } })); },
  setPlacing(specId) { set({ placing: specId, tool: "select", panel: specId ? null : get().panel }); },
  setProbePick(p) { set({ probePick: p }); },
  setStageMessage(text) { set({ stageMessage: text ? { text, at: Date.now() } : null }); },
  highlight(partIds, note, ms = 6000) { set({ highlights: { partIds, note, until: Date.now() + ms } }); setTimeout(() => { if (get().highlights && get().highlights!.until <= Date.now()) set({ highlights: null }); }, ms + 50); },

  logReading(r) {
    const id = newId("r");
    set((s) => ({ readings: [...s.readings, { ...r, id, t: r.t ?? s.simTime }], dirtyTick: s.dirtyTick + 1 }));
    get().evaluate();
  },
  deleteReading(id) { set((s) => ({ readings: s.readings.filter((r) => r.id !== id), dirtyTick: s.dirtyTick + 1 })); get().evaluate(); },

  setSim(p) {
    set(p as Partial<LabState>);
    get().evaluate();
  },

  pushInsight(i) {
    const s = get();
    if (s.dismissedCauses.includes(i.cause)) return;
    set({ insight: { ...i, id: newId("i"), at: Date.now() } });
  },
  dismissInsight() { set((s) => ({ dismissedCauses: s.insight ? [...s.dismissedCauses, s.insight.cause] : s.dismissedCauses, insight: null })); },

  evaluate() {
    const s = get();
    const ctx = { scene: s.scene, snapshot: s.snapshot, readings: s.readings, running: s.run === "running" };
    const goals = s.template?.goals ?? [];
    const steps = s.template?.steps ?? [];
    const goalResults = evaluateGoals(goals, ctx);
    const stepState = evaluateSteps(steps, ctx);
    const done = s.mode === "guided" ? steps.length > 0 && stepState.current >= steps.length : goals.length > 0 && goalResults.every((g) => g.ok);
    const same = JSON.stringify(goalResults) === JSON.stringify(s.goalResults) && JSON.stringify(stepState) === JSON.stringify(s.stepState);
    if (!same || (done && !s.completed && s.mode !== "sandbox")) {
      set({ goalResults, stepState, completed: s.mode !== "sandbox" && (s.completed || done), run: s.mode !== "sandbox" && done && s.run === "running" ? "complete" : s.run });
    }
  },

  setSave(save) { set({ save, lastSavedAt: save === "saved" ? Date.now() : get().lastSavedAt }); },

  reset() {
    const s = get();
    set({ scene: clone(s.template?.startScene ?? emptyScene(s.labType)), history: emptyHistory(), run: "editing", snapshot: null, fault: null, simTime: 0, completed: false, selection: [], selectedConn: null, dirtyTick: s.dirtyTick + 1, save: "saving", actions: [...s.actions, "reset lab"].slice(-12) });
    get().evaluate();
  },
}));
