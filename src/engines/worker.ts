/// <reference lib="webworker" />
import { createEngine } from "./index";
import type { Engine, WorkerIn, WorkerOut } from "@/lab/types";

let engine: Engine | null = null;
const post = (m: WorkerOut) => (self as unknown as Worker).postMessage(m);

function publish() {
  if (!engine) return;
  post({ t: "state", snapshot: engine.snapshot(), events: engine.events() });
}

self.onmessage = (e: MessageEvent<WorkerIn>) => {
  try {
    const m = e.data;
    switch (m.t) {
      case "init": engine = createEngine(m.scene.labType); engine.init(m.scene); publish(); break;
      case "step": engine?.step(m.dt); publish(); break;
      case "apply": engine?.apply(m.change); publish(); break;
      case "reset": engine?.reset(); publish(); break;
      case "probe": if (engine) post({ t: "probe", token: m.token, values: engine.readings(m.requests) }); break;
    }
  } catch (err) {
    post({ t: "error", message: err instanceof Error ? err.message : String(err) });
  }
};
