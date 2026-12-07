import { createClient } from "@/lib/supabase/client";
import type { LabMode, LabType } from "@/lab/types";
import { emptyHistory, emptyScene } from "@/lab/types";

/**
 * Create a scene row and return its id. The app opens it at /lab/<id>.
 * - Sandbox: no topic, mode "sandbox".
 * - Course lab: pass topicId; the lab page loads the topic's template into the scene on first open.
 * - Branch: pass branchOf and the scene to copy.
 */
export async function createScene(opts: {
  labType: LabType;
  mode?: LabMode;
  topicId?: string | null;
  title?: string;
  branchOf?: string | null;
  scene?: unknown;
}): Promise<string> {
  const supabase = createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw new Error("Not signed in");
  const { data, error } = await supabase
    .from("scenes")
    .insert({
      user_id: auth.user.id,
      lab_type: opts.labType,
      mode: opts.mode ?? (opts.topicId ? "goal" : "sandbox"),
      topic_id: opts.topicId ?? null,
      title: opts.title ?? (opts.topicId ? "Course lab" : "Sandbox"),
      branch_of: opts.branchOf ?? null,
      scene: opts.scene ?? emptyScene(opts.labType),
      history: emptyHistory(),
    })
    .select("id")
    .single();
  if (error) throw error;
  return data.id as string;
}
