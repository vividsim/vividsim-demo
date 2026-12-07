import type { LabType } from "@/lab/types";
import type { ComponentSpecT } from "@/lab/specSchema";
import type { ComponentRow } from "@/lib/types";
import type { TutorContext } from "@/lib/ai/context";

export type { TutorContext };

async function post<T>(url: string, body: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  } catch {
    throw new Error("You're offline. Reconnect and try again.");
  }
  const data = await res.json().catch(() => ({}));
  if (res.ok) return data as T;
  if (res.status === 401) throw new Error("Your session expired. Please sign in again.");
  if (res.status === 429) throw new Error(data.error ?? "You've hit the AI limit. Try again later.");
  if (res.status === 503) throw new Error(data.error ?? "This feature isn't set up yet.");
  throw new Error(data.error ?? "Something went wrong. Please try again.");
}

export const askTutor = (body: { message: string; helpLevel: "nudge" | "hint" | "walkthrough"; context: TutorContext; history: { role: "user" | "assistant"; text: string }[] }) =>
  post<{ text: string; partIds: string[]; actions?: ("show-formula" | "highlight")[] }>("/api/ai/tutor", body);

export const generateComponent = (body: { prompt: string; labType: LabType; forceNew?: boolean }) =>
  post<{ spec?: ComponentSpecT; checks: { label: string; ok: boolean; note?: string }[]; match?: ComponentRow; error?: string }>("/api/ai/generate", body);

export interface ParsedOutline {
  title: string;
  courses: { title: string; code?: string; summary?: string; topics: { title: string; summary?: string; learningGoals: string[]; suggestedLabType: LabType | null; estMinutes?: number; labReady?: boolean }[] }[];
}
export const parseCurriculum = (body: { assetId?: string; text?: string }) => post<ParsedOutline>("/api/ai/parse-curriculum", body);

export async function requestInsight(ctx: TutorContext & { event?: { severity: string; cause: string; message: string; partId?: string } }): Promise<{ text: string; partIds: string[]; cause: string } | null> {
  try {
    const r = await post<{ insight: { text: string; partIds: string[]; cause: string } | null }>("/api/ai/insight", ctx);
    return r.insight;
  } catch { return null; } // insights are optional: fail quietly
}

export async function uploadFile(file: File): Promise<{ assetId: string; key: string; url?: string }> {
  const form = new FormData();
  form.append("file", file);
  let res: Response;
  try { res = await fetch("/api/upload", { method: "POST", body: form }); } catch { throw new Error("You're offline. Reconnect and try again."); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? "Upload failed.");
  return data;
}
