import { NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { createClient } from "@/lib/supabase/server";
import { putObject, publicUrl, r2Configured } from "@/lib/r2";

const MAX = 4 * 1024 * 1024; // Vercel request bodies are capped at 4.5 MB
const KINDS: Record<string, string> = { "application/pdf": "pdf", "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx", "text/plain": "txt", "text/markdown": "md", "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };

export async function POST(req: Request) {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
  if (!r2Configured()) return NextResponse.json({ error: "File storage isn't set up yet. Ask the platform admin to configure Cloudflare R2." }, { status: 503 });
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "No file received." }, { status: 400 });
  const kind = KINDS[file.type] ?? (file.name.toLowerCase().endsWith(".md") ? "md" : file.name.toLowerCase().endsWith(".txt") ? "txt" : null);
  if (!kind) return NextResponse.json({ error: "Upload a PDF, Word (.docx), text, Markdown or image file." }, { status: 415 });
  if (file.size > MAX) return NextResponse.json({ error: "That file is over 4 MB. Split it or paste the text instead." }, { status: 413 });
  const safe = file.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-80);
  const key = `u/${auth.user.id}/${randomUUID()}-${safe}`;
  await putObject(key, Buffer.from(await file.arrayBuffer()), file.type || "application/octet-stream");
  const { data, error } = await supabase.from("assets").insert({ r2_key: key, kind, owner: auth.user.id, size: file.size }).select("id").single();
  if (error) return NextResponse.json({ error: "Couldn't record the upload." }, { status: 500 });
  const isImage = ["png", "jpg", "webp"].includes(kind);
  return NextResponse.json({ assetId: data.id, key, url: isImage ? publicUrl(key) : undefined });
}
