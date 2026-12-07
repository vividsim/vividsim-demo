"use client";
import { useEffect, useState } from "react";
import { useLab } from "@/lab/store";
import LabShell from "@/components/lab/shell/LabShell";
import { loadLocal } from "@/lab/runtime/useLabRuntime";
import type { History, LabMode, LabTemplate, LabType, Scene } from "@/lab/types";
import type { ComponentSpecT } from "@/lab/specSchema";

interface Props {
  row: { id: string; labType: LabType; mode: LabMode; title: string; branchOf: string | null; updatedAt: string };
  scene: Scene; history: History;
  course: { courseTitle: string; topicTitle: string; topicId: string; curriculumTitle?: string } | null;
  template: LabTemplate | null; specs: ComponentSpecT[];
  profile: { level: number | null; insights: boolean; reduceMotion: boolean; dataSaver: boolean };
}

export default function LabClient({ row, scene, history, course, template, specs, profile }: Props) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    // the newer of the local copy and the server copy wins
    const local = loadLocal(row.id);
    const remoteAt = new Date(row.updatedAt).getTime();
    const useLocal = !!local && local.updatedAt > remoteAt;
    useLab.getState().load({
      sceneId: row.id, labType: row.labType, mode: row.mode, title: row.title, branchOf: row.branchOf, course, template,
      scene: useLocal ? local!.scene : scene, history: useLocal ? (local!.history as History) : history,
    });
    useLab.getState().registerSpecs(specs);
    setReady(true);
    return () => useLab.getState().load({ sceneId: "", labType: row.labType, mode: "sandbox", title: "" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [row.id]);
  if (!ready) return null;
  return <LabShell profile={profile} />;
}
