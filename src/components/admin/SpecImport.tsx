"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { validateSpec } from "@/lab/validator";

type Line = { name: string; ok: boolean; note: string };

export default function SpecImport() {
  const [lines, setLines] = useState<Line[]>([]);
  const [busy, setBusy] = useState(false);
  const router = useRouter();

  async function run(files: FileList | null) {
    if (!files?.length) return;
    setBusy(true); setLines([]);
    const sb = createClient();
    const out: Line[] = [];
    for (const f of Array.from(files)) {
      let json: unknown;
      try { json = JSON.parse(await f.text()); } catch { out.push({ name: f.name, ok: false, note: "Not valid JSON" }); continue; }
      for (const item of Array.isArray(json) ? json : [json]) {
        const label = (item as { id?: string })?.id ?? f.name;
        const labType = (item as { labType?: never })?.labType;
        const v = validateSpec(item, { labType });
        if (!v.ok || !v.spec) { out.push({ name: label, ok: false, note: v.issues.slice(0, 3).map((i) => `${i.path}: ${i.message}`).join("; ") || "Failed validation" }); continue; }
        const spec = { ...v.spec, status: "verified" as const };
        const { data: ex } = await sb.from("components").select("id,version").eq("slug", spec.id).is("owner", null).maybeSingle();
        const row = { slug: spec.id, kind: spec.kind, lab_type: spec.labType, name: spec.name, spec, owner: null, visibility: "public", status: "verified", submitted: false };
        const { error } = ex ? await sb.from("components").update(row).eq("id", ex.id) : await sb.from("components").insert(row);
        out.push({ name: label, ok: !error, note: error ? error.message : ex ? "Updated" : "Added" });
      }
    }
    setLines(out); setBusy(false); router.refresh();
  }
  return (
    <div className="stack">
      <input type="file" accept=".json,application/json" multiple disabled={busy} onChange={(e) => run(e.target.files)} aria-label="Spec files" />
      {busy && <span className="t-body t-muted" role="status">Importing…</span>}
      {lines.length > 0 && <ul className="stack" style={{ listStyle: "none", padding: 0, margin: 0 }}>{lines.map((l, i) => <li key={i} className="t-body">{l.ok ? "OK" : "Failed"} · {l.name} · {l.note}</li>)}</ul>}
    </div>
  );
}
