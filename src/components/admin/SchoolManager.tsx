"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import type { Institution } from "@/lib/types";

export default function SchoolManager({ items }: { items: Institution[] }) {
  const [name, setName] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const router = useRouter();
  const sb = createClient();
  async function add() {
    if (name.trim().length < 2) return;
    const { error } = await sb.from("institutions").insert({ name: name.trim(), kind: "school", verified: true });
    if (error) { setErr(error.message); return; }
    setName(""); setErr(null); router.refresh();
  }
  async function flip(i: Institution) { const { error } = await sb.from("institutions").update({ verified: !i.verified }).eq("id", i.id); if (error) setErr(error.message); else router.refresh(); }
  async function del(i: Institution) { if (!confirm(`Delete ${i.name}? Profiles and curriculums keep their content but lose the school link.`)) return; const { error } = await sb.from("institutions").delete().eq("id", i.id); if (error) setErr(error.message); else router.refresh(); }
  return (
    <div className="stack">
      <div className="row"><input className="input grow" placeholder="School name" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} maxLength={120} /><button className="btn btn--primary" onClick={add}>Add school</button></div>
      {err && <div className="notice notice--error" role="alert">{err}</div>}
      {items.length > 0 && <div className="table-wrap"><table className="table"><thead><tr><th>Name</th><th>Type</th><th>Verified</th><th /></tr></thead>
        <tbody>{items.map((i) => <tr key={i.id}><td>{i.name}</td><td>{i.kind}</td><td><button className={`chip ${i.verified ? "chip--on" : "chip--outline"}`} onClick={() => flip(i)} aria-pressed={i.verified}>{i.verified ? "Verified" : "Unverified"}</button></td><td><button className="btn btn--ghost btn--sm" onClick={() => del(i)}>Delete</button></td></tr>)}</tbody></table></div>}
    </div>
  );
}
