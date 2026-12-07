import type { Metadata } from "next";
import Link from "next/link";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { Empty, TrustBadge } from "@/components/ui";
import SpecImport from "@/components/admin/SpecImport";
import { LAB_LABEL, type ComponentRow } from "@/lib/types";

export const metadata: Metadata = { title: "Component library" };
export const dynamic = "force-dynamic";

export default async function LibraryAdmin() {
  await requireStaff();
  const sb = await createClient();
  const { data } = await sb.from("components").select("id,name,slug,lab_type,kind,status,version").is("owner", null).order("lab_type").order("name");
  const rows = (data ?? []) as Pick<ComponentRow, "id" | "name" | "slug" | "lab_type" | "kind" | "status" | "version">[];
  return (
    <div className="stack-lg">
      <h1 className="t-title">Component library</h1>
      <section className="card stack">
        <div className="t-heading">Import specs</div>
        <p className="t-body t-muted">Choose one or more JSON files from the <code>specs/</code> folder (a single spec or an array). Each is validated, then added as Verified. Importing a spec with an existing id updates it.</p>
        <SpecImport />
      </section>
      <section className="stack">
        <div className="t-heading">Platform components ({rows.length})</div>
        {rows.length ? <div className="table-wrap"><table className="table"><thead><tr><th>Name</th><th>Id</th><th>Lab</th><th>Kind</th><th>Version</th><th>Status</th></tr></thead>
          <tbody>{rows.map((r) => <tr key={r.id}><td><Link href={`/component/${r.id}`}>{r.name}</Link></td><td>{r.slug}</td><td>{LAB_LABEL[r.lab_type]}</td><td>{r.kind}</td><td>{r.version}</td><td><TrustBadge status={r.status} /></td></tr>)}</tbody></table></div>
          : <Empty icon="cube" title="No platform components yet" body="Import the spec files to give learners their parts." />}
      </section>
    </div>
  );
}
