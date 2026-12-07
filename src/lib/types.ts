import type { LabMode, LabType, Scene, History, Goal, Step } from "@/lab/types";
import type { ComponentSpecT } from "@/lab/specSchema";

export type Visibility = "private" | "school" | "public";
export type Trust = "unverified" | "community" | "verified" | "rejected";
export type PublishStatus = "draft" | "pending_review" | "published" | "rejected" | "removed";
export type Role = "creator" | "school_admin" | "reviewer" | "moderator" | "staff";

export interface Profile {
  id: string; name: string; school: string | null; faculty: string | null; department: string | null;
  level: number | null; interests: string[]; roles: Role[]; onboarded: boolean; institution_id: string | null;
  suspended: boolean; settings: { insights: boolean; dataSaver: boolean; reduceMotion: boolean }; created_at: string;
}
export interface Institution { id: string; parent_id: string | null; name: string; kind: "school" | "faculty" | "department"; verified: boolean }
export interface Curriculum {
  id: string; owner: string; institution_id: string | null; department: string | null; level: number | null;
  title: string; description: string | null; kind: "official" | "community" | "personal";
  visibility: Visibility; status: PublishStatus; source_asset: string | null; created_at: string; updated_at: string;
}
export interface Course { id: string; curriculum_id: string; title: string; code: string | null; summary: string | null; outline_order: number }
export interface Topic {
  id: string; course_id: string; title: string; summary: string | null; learning_goals: string[];
  lab_template_id: string | null; suggested_lab_type: LabType | null; default_mode: LabMode; mode_locked: boolean;
  est_minutes: number | null; outline_order: number;
}
export interface LabTemplateRow { id: string; owner: string; lab_type: LabType; start_scene: Scene; goals: Goal[]; steps: Step[]; allowed_parts: string[] }
export interface ComponentRow {
  id: string; slug: string | null; kind: "component" | "instrument"; lab_type: LabType; name: string; spec: ComponentSpecT;
  owner: string | null; visibility: Visibility; status: Trust; submitted: boolean; verified_by: string | null; version: number;
  created_at: string; updated_at: string;
}
export interface SceneRow {
  id: string; user_id: string; topic_id: string | null; lab_type: LabType; title: string; mode: LabMode;
  scene: Scene; history: History; branch_of: string | null; updated_at: string; created_at: string;
}
export interface ProgressRow { user_id: string; topic_id: string; percent: number; goals_met: number; completed_at: string | null; xp: number; updated_at: string }
export interface ReportRow {
  id: string; reporter: string | null; target_type: "component" | "curriculum" | "user" | "scene"; target_id: string;
  reason: string; details: string | null; status: "open" | "actioned" | "dismissed"; handled_by: string | null;
  resolution: string | null; created_at: string; handled_at: string | null;
}
export interface NotificationRow { id: string; user_id: string; kind: string; title: string; body: string | null; link: string | null; read: boolean; created_at: string }

export const LAB_LABEL: Record<LabType, string> = { electronics: "Electronics", structural: "Structural", mechanical: "Mechanical" };
export const MODE_LABEL: Record<LabMode, string> = { guided: "Guided", goal: "Goal-guided", sandbox: "Sandbox" };
export const TRUST_LABEL: Record<Trust, string> = { unverified: "Unverified", community: "Community", verified: "Verified", rejected: "Rejected" };
