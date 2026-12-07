"use client";
import { useCallback, useEffect, useRef } from "react";
import { useLab } from "../store";
import type { ProbeRequest, WorkerIn, WorkerOut, Scene } from "../types";
import { firstFault, mergeEvents, pickNewer, shouldInsight } from "./events";
import { buildTutorContext } from "./tutorContext";
import { requestInsight } from "@/lib/aiClient";
import { createClient } from "@/lib/supabase/client";

const key = (id: string) => `lab:${id}`;
interface Local { updatedAt: number; scene: Scene; history: unknown; readings: unknown; mode: string; title: string }

/** Owns the simulation worker and autosave. Local first, then Supabase; last write wins. */
export function useLabRuntime(opts: { insights?: boolean; local?: boolean } = {}) {
  const worker = useRef<Worker | null>(null);
  const raf = useRef(0);
  const lastTs = useRef(0);
  const probes = useRef(new Map<number, (v: Record<string, number>) => void>());
  const token = useRef(0);
  const lastInsight = useRef(0);
  const sceneRef = useRef<Scene | null>(null);

  const send = useCallback((m: WorkerIn) => worker.current?.postMessage(m), []);

  /* worker lifecycle */
  useEffect(() => {
    const w = new Worker(new URL("../../engines/worker.ts", import.meta.url), { type: "module" });
    worker.current = w;
    w.onmessage = (e: MessageEvent<WorkerOut>) => {
      const m = e.data;
      const s = useLab.getState();
      if (m.t === "state") {
        const recent = mergeEvents(s.recentEvents, m.events);
        const fault = firstFault(m.events) ?? (m.snapshot.fault ? s.fault : null);
        const patch: Parameters<typeof s.setSim>[0] = { snapshot: m.snapshot, recentEvents: recent, simTime: m.snapshot.t, fault };
        if (fault && s.run === "running") patch.run = "fault";
        s.setSim(patch);
        for (const ev of m.events) {
          if (shouldInsight({ event: ev, now: Date.now(), lastAt: lastInsight.current, dismissed: s.dismissedCauses, enabled: opts.insights !== false })) {
            lastInsight.current = Date.now();
            requestInsight({ ...buildTutorContext(), event: { severity: ev.severity, cause: ev.cause, message: ev.message, partId: ev.partId } }).then((i) => { if (i) useLab.getState().pushInsight({ cause: i.cause, text: i.text, partIds: i.partIds }); });
            break;
          }
        }
      } else if (m.t === "probe") { probes.current.get(m.token)?.(m.values); probes.current.delete(m.token); }
      else if (m.t === "error") console.warn("[sim]", m.message);
    };
    return () => { cancelAnimationFrame(raf.current); w.terminate(); worker.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* (re)initialise the engine whenever the scene or lab changes */
  useEffect(() => {
    return useLab.subscribe((s, o) => {
      if (!worker.current) return;
      if (s.scene !== o.scene || s.sceneId !== o.sceneId) { sceneRef.current = s.scene; send({ t: "init", scene: s.scene }); }
    });
  }, [send]);
  useEffect(() => { const s = useLab.getState(); sceneRef.current = s.scene; send({ t: "init", scene: s.scene }); }, [send]);

  /* simulation loop */
  const loop = useCallback((ts: number) => {
    const s = useLab.getState();
    if (s.run !== "running") { lastTs.current = 0; return; }
    const dt = lastTs.current ? Math.min(1 / 30, (ts - lastTs.current) / 1000) : 1 / 60;
    lastTs.current = ts;
    send({ t: "step", dt: dt * s.speed });
    raf.current = requestAnimationFrame(loop);
  }, [send]);

  useEffect(() => useLab.subscribe((s, o) => { if (s.run === "running" && o.run !== "running") { lastTs.current = 0; raf.current = requestAnimationFrame(loop); } }), [loop]);

  const play = useCallback(() => { const s = useLab.getState(); if (s.run === "fault") return; useLab.setState({ run: "running" }); s.evaluate(); }, []);
  const pause = useCallback(() => { useLab.setState({ run: "paused" }); }, []);
  const stop = useCallback(() => { cancelAnimationFrame(raf.current); useLab.setState({ run: "editing", fault: null, recentEvents: [] }); send({ t: "reset" }); }, [send]);
  const step = useCallback(() => { send({ t: "step", dt: 0.02 }); }, [send]);
  const probe = useCallback((requests: ProbeRequest[]) => new Promise<Record<string, number>>((resolve) => { const t = ++token.current; probes.current.set(t, resolve); send({ t: "probe", requests, token: t }); setTimeout(() => { if (probes.current.delete(t)) resolve({}); }, 1500); }), [send]);

  /* autosave: local first (immediately), then Supabase (debounced) */
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const unsub = useLab.subscribe((s, o) => {
      if (s.dirtyTick === o.dirtyTick || !s.sceneId) return;
      const id = s.sceneId;
      const snap: Local = { updatedAt: Date.now(), scene: s.scene, history: s.history, readings: s.readings, mode: s.mode, title: s.title };
      try { localStorage.setItem(key(id), JSON.stringify(snap)); } catch { /* storage full or blocked */ }
      if (opts.local) { useLab.getState().setSave("saved"); return; }
      clearTimeout(timer);
      timer = setTimeout(async () => {
        const cur = useLab.getState();
        if (cur.sceneId !== id) return;
        if (typeof navigator !== "undefined" && !navigator.onLine) { cur.setSave("offline"); return; }
        const supabase = createClient();
        const { error } = await supabase.from("scenes").update({ scene: cur.scene, history: cur.history, mode: cur.mode, title: cur.title, updated_at: new Date().toISOString() }).eq("id", id);
        if (error) { cur.setSave("error"); return; }
        if (cur.readings.length) {
          await supabase.from("readings").delete().eq("scene_id", id);
          await supabase.from("readings").insert(cur.readings.map((r) => ({ scene_id: id, point: r.point, value: r.value, unit: r.unit, t: r.t })));
        }
        cur.setSave("saved");
      }, 800);
    });
    const online = () => useLab.setState((s) => ({ dirtyTick: s.dirtyTick + 1 }));
    window.addEventListener("online", online);
    return () => { unsub(); clearTimeout(timer); window.removeEventListener("online", online); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return { play, pause, stop, step, probe };
}

/** On open: the newer of the local copy and the server copy wins. */
export function loadLocal(id: string): Local | null {
  try { const raw = localStorage.getItem(key(id)); return raw ? (JSON.parse(raw) as Local) : null; } catch { return null; }
}
export { pickNewer };
