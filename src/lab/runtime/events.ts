import type { EngineEvent } from "../types";

/** Keep the most recent events, one per cause, newest last. */
export function mergeEvents(existing: EngineEvent[], incoming: EngineEvent[], max = 12): EngineEvent[] {
  const byCause = new Map(existing.map((e) => [e.cause, e]));
  for (const e of incoming) byCause.set(e.cause, e);
  return [...byCause.values()].sort((a, b) => a.t - b.t).slice(-max);
}

export const firstFault = (evs: EngineEvent[]): EngineEvent | null => evs.find((e) => e.severity === "fault") ?? null;

/** Should a proactive insight be requested? Rate-limited, never for dismissed causes. */
export function shouldInsight(opts: { event?: EngineEvent; now: number; lastAt: number; dismissed: string[]; enabled: boolean; minGapMs?: number }): boolean {
  if (!opts.enabled) return false;
  if (opts.now - opts.lastAt < (opts.minGapMs ?? 90000)) return false;
  if (opts.event && opts.dismissed.includes(opts.event.cause)) return false;
  return !!opts.event && opts.event.severity !== "info";
}

/** Autosave merge: prefer the newer of local and remote. */
export function pickNewer<T extends { updatedAt: number }>(local: T | null, remote: T | null): T | null {
  if (!local) return remote;
  if (!remote) return local;
  return local.updatedAt >= remote.updatedAt ? local : remote;
}
