import type { LabType, Scene } from "@/lab/types";
import { createScene } from "@/lib/labs";

const KEY = "demoScene";

/** Remember the no-account demo scene so it can be saved after sign-up. */
export function saveDemoForSignup(scene: Scene, labType: LabType) {
  try { localStorage.setItem(KEY, JSON.stringify({ scene, labType, at: Date.now() })); } catch { /* ignore */ }
}
export function loadDemo(): { scene: Scene; labType: LabType } | null {
  try { const r = localStorage.getItem(KEY); return r ? JSON.parse(r) : null; } catch { return null; }
}
/** After login: turn a stored demo scene into a real scene row. Returns its id or null. */
export async function importDemoScene(): Promise<string | null> {
  const d = loadDemo();
  if (!d || !d.scene.parts.length) return null;
  const id = await createScene({ labType: d.labType, mode: "sandbox", title: "My demo lab", scene: d.scene });
  try { localStorage.removeItem(KEY); } catch { /* ignore */ }
  return id;
}
