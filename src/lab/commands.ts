import type { Command, Connection, Part, ParamValue, Scene, History } from "./types";

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));

function setParam(params: Record<string, ParamValue>, key: string, v: ParamValue | null) {
  if (v === null) delete params[key];
  else params[key] = v;
}

/** Pure: returns a new scene with the command applied. */
export function applyCommand(scene: Scene, cmd: Command): Scene {
  switch (cmd.t) {
    case "add_part":
      if (scene.parts.some((p) => p.id === cmd.part.id)) return scene;
      return { ...scene, parts: [...scene.parts, clone(cmd.part)] };
    case "remove_part": {
      const ids = new Set(cmd.connections.map((c) => c.id));
      return {
        ...scene,
        parts: scene.parts.filter((p) => p.id !== cmd.part.id),
        connections: scene.connections.filter(
          (c) => !ids.has(c.id) && c.a.part !== cmd.part.id && c.b.part !== cmd.part.id
        ),
      };
    }
    case "move_part":
      return { ...scene, parts: scene.parts.map((p) => (p.id === cmd.id ? { ...p, pos: [...cmd.to] as Part["pos"] } : p)) };
    case "rotate_part":
      return { ...scene, parts: scene.parts.map((p) => (p.id === cmd.id ? { ...p, rot: cmd.to } : p)) };
    case "set_param":
      return {
        ...scene,
        parts: scene.parts.map((p) => {
          if (p.id !== cmd.id) return p;
          const params = { ...p.params };
          setParam(params, cmd.key, cmd.to);
          return { ...p, params };
        }),
      };
    case "add_conn":
      if (scene.connections.some((c) => c.id === cmd.conn.id)) return scene;
      return { ...scene, connections: [...scene.connections, clone(cmd.conn)] };
    case "remove_conn":
      return { ...scene, connections: scene.connections.filter((c) => c.id !== cmd.conn.id) };
    case "set_conn_param":
      return {
        ...scene,
        connections: scene.connections.map((c) => {
          if (c.id !== cmd.id) return c;
          const params = { ...c.params };
          setParam(params, cmd.key, cmd.to);
          return { ...c, params };
        }),
      };
    case "batch":
      return cmd.cmds.reduce(applyCommand, scene);
  }
}

export function invert(cmd: Command): Command {
  switch (cmd.t) {
    case "add_part":
      return { t: "remove_part", part: cmd.part, connections: [] };
    case "remove_part":
      // Restoring a part also restores the connections removed with it.
      return {
        t: "batch",
        cmds: [{ t: "add_part", part: cmd.part }, ...cmd.connections.map((conn) => ({ t: "add_conn", conn }) as Command)],
      };
    case "move_part":
      return { ...cmd, from: cmd.to, to: cmd.from };
    case "rotate_part":
      return { ...cmd, from: cmd.to, to: cmd.from };
    case "set_param":
    case "set_conn_param":
      return { ...cmd, from: cmd.to, to: cmd.from };
    case "add_conn":
      return { t: "remove_conn", conn: cmd.conn };
    case "remove_conn":
      return { t: "add_conn", conn: cmd.conn };
    case "batch":
      return { t: "batch", label: cmd.label, cmds: [...cmd.cmds].reverse().map(invert) };
  }
}

/** Build a remove_part command that remembers the connections it will delete. */
export function removePartCommand(scene: Scene, id: string): Command | null {
  const part = scene.parts.find((p) => p.id === id);
  if (!part) return null;
  const connections = scene.connections.filter((c) => c.a.part === id || c.b.part === id);
  return { t: "remove_part", part: clone(part), connections: clone(connections) };
}

export const MAX_HISTORY = 200;

/** Run a command: new scene + new history. Clears the redo stack. */
export function run(scene: Scene, history: History, cmd: Command): { scene: Scene; history: History } {
  const past = [...history.past, cmd];
  if (past.length > MAX_HISTORY) past.shift();
  return { scene: applyCommand(scene, cmd), history: { past, future: [] } };
}

export function undo(scene: Scene, history: History): { scene: Scene; history: History; cmd: Command | null } {
  const cmd = history.past[history.past.length - 1];
  if (!cmd) return { scene, history, cmd: null };
  return {
    scene: applyCommand(scene, invert(cmd)),
    history: { past: history.past.slice(0, -1), future: [...history.future, cmd] },
    cmd: invert(cmd),
  };
}

export function redo(scene: Scene, history: History): { scene: Scene; history: History; cmd: Command | null } {
  const cmd = history.future[history.future.length - 1];
  if (!cmd) return { scene, history, cmd: null };
  return {
    scene: applyCommand(scene, cmd),
    history: { past: [...history.past, cmd], future: history.future.slice(0, -1) },
    cmd,
  };
}

/** Flatten a command to the scene changes an engine needs. */
export type Flat = { kind: "part"; id: string } | { kind: "conn"; id: string };
export function touched(cmd: Command): Flat[] {
  switch (cmd.t) {
    case "add_part": return [{ kind: "part", id: cmd.part.id }];
    case "remove_part": return [{ kind: "part", id: cmd.part.id }, ...cmd.connections.map((c) => ({ kind: "conn", id: c.id }) as Flat)];
    case "move_part": case "rotate_part": case "set_param": return [{ kind: "part", id: cmd.id }];
    case "add_conn": case "remove_conn": return [{ kind: "conn", id: cmd.conn.id }];
    case "set_conn_param": return [{ kind: "conn", id: cmd.id }];
    case "batch": return cmd.cmds.flatMap(touched);
  }
}

export function newId(prefix: string): string {
  return `${prefix}${Math.random().toString(36).slice(2, 8)}`;
}

export function nextLabel(scene: Scene, prefix: string): string {
  const n = scene.parts.filter((p) => (p.label ?? "").startsWith(prefix)).length + 1;
  return `${prefix}${n}`;
}

export type { Connection };
