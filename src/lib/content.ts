import { createClient } from "@/lib/supabase/server";
import type { Course, LabTemplateRow, Topic } from "@/lib/types";
import type { LabTemplate, LabType } from "@/lab/types";
import { emptyScene } from "@/lab/types";

/** Map a lab_templates row (or nothing) to the LabTemplate the lab uses. */
export function toLabTemplate(row: LabTemplateRow | null, fallbackType: LabType): LabTemplate {
  if (!row) return { labType: fallbackType, startScene: emptyScene(fallbackType), goals: [], steps: [], allowedParts: [] };
  return {
    labType: row.lab_type,
    startScene: row.start_scene?.parts ? { ...row.start_scene, labType: row.lab_type } : emptyScene(row.lab_type),
    goals: row.goals ?? [], steps: row.steps ?? [], allowedParts: row.allowed_parts ?? [],
  };
}

export async function loadTopicForLab(topicId: string): Promise<{ course: Course; topic: Topic; curriculumTitle: string | null; template: LabTemplate } | null> {
  const supabase = await createClient();
  const { data: topic } = await supabase.from("topics").select("*").eq("id", topicId).maybeSingle();
  if (!topic) return null;
  const { data: course } = await supabase.from("courses").select("*").eq("id", topic.course_id).maybeSingle();
  if (!course) return null;
  const { data: cur } = await supabase.from("curriculums").select("title").eq("id", course.curriculum_id).maybeSingle();
  let row: LabTemplateRow | null = null;
  if (topic.lab_template_id) { const { data } = await supabase.from("lab_templates").select("*").eq("id", topic.lab_template_id).maybeSingle(); row = data as LabTemplateRow | null; }
  return { course: course as Course, topic: topic as Topic, curriculumTitle: cur?.title ?? null, template: toLabTemplate(row, (topic.suggested_lab_type as LabType) ?? "electronics") };
}
