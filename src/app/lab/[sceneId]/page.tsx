import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getProfile } from "@/lib/auth";
import { loadTopicForLab } from "@/lib/content";
import LabClient from "./LabClient";
import type { SceneRow, ComponentRow } from "@/lib/types";
import { emptyScene } from "@/lab/types";

export const dynamic = "force-dynamic";

export default async function LabPage({ params }: { params: Promise<{ sceneId: string }> }) {
  const { sceneId } = await params;
  const profile = await getProfile();
  if (!profile) redirect(`/login?next=/lab/${sceneId}`);
  const supabase = await createClient();
  const { data } = await supabase.from("scenes").select("*").eq("id", sceneId).maybeSingle();
  if (!data) notFound();
  const row = data as SceneRow;
  const topic = row.topic_id ? await loadTopicForLab(row.topic_id) : null;
  const empty = !row.scene?.parts?.length && !row.history?.past?.length;
  const scene = empty && topic ? { ...topic.template.startScene, labType: row.lab_type } : row.scene?.parts ? row.scene : emptyScene(row.lab_type);

  const specIds = [...new Set(scene.parts.map((p) => p.spec))];
  let specs: ComponentRow[] = [];
  if (specIds.length) {
    const { data: c } = await supabase.from("components").select("*").eq("lab_type", row.lab_type).limit(300);
    specs = ((c ?? []) as ComponentRow[]).filter((x) => specIds.includes(x.spec.id) || x.status === "verified");
  }
  return (
    <LabClient
      row={{ id: row.id, labType: row.lab_type, mode: row.mode, title: row.title, branchOf: row.branch_of, updatedAt: row.updated_at }}
      scene={scene} history={row.history ?? { past: [], future: [] }}
      course={topic ? { courseTitle: topic.course.title, topicTitle: topic.topic.title, topicId: topic.topic.id, curriculumTitle: topic.curriculumTitle ?? undefined } : null}
      template={topic?.template ?? null}
      specs={specs.map((s) => ({ ...s.spec, status: s.status }))}
      profile={{ level: profile.level, insights: profile.settings?.insights !== false, reduceMotion: !!profile.settings?.reduceMotion, dataSaver: !!profile.settings?.dataSaver }}
    />
  );
}
