import Link from "next/link";
import { notFound } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { Icon } from "@/components/Icon";
import { TrustBadge } from "@/components/ui";
import SpecPreview from "@/lab/three/SpecPreview";
import SaveButton from "@/components/app/SaveButton";
import ReportButton from "@/components/app/ReportButton";
import SubmitReview from "@/components/app/SubmitReview";
import { LAB_LABEL, type ComponentRow } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function ComponentPage({ params }: { params: Promise<{ id: string }> }) {
  const p = await requireProfile();
  const { id } = await params;
  const sb = await createClient();
  const isUuid = /^[0-9a-f-]{36}$/i.test(id);
  const { data } = await sb.from("components").select("*").eq(isUuid ? "id" : "slug", id).maybeSingle();
  if (!data) notFound();
  const c = data as ComponentRow;
  const { data: sv } = await sb.from("library_items").select("item_id").eq("user_id", p.id).eq("item_type", "component").eq("item_id", c.id);
  const mine = c.owner === p.id;
  const info = c.spec.info;
  return (
    <main className="screen">
      <header className="page-head"><Link href="/library" className="icon-btn" aria-label="Back"><Icon name="chevronLeft" /></Link><h1 className="t-title grow">{c.name}</h1></header>
      <div className="stack-lg">
        <SpecPreview spec={c.spec} height={260} autoRotate showPins />
        <div className="row wrap"><TrustBadge status={c.status} /><span className="chip chip--outline">{LAB_LABEL[c.lab_type]}</span><span className="grow" />{!mine && <SaveButton type="component" id={c.id} saved={!!sv?.length} />}{!mine && <ReportButton type="component" id={c.id} />}</div>
        <p className="t-body">{info.summary}</p>
        {info.uses.length > 0 && <section><div className="t-heading" style={{ marginBottom: 8 }}>Common uses</div><ul className="stack" style={{ paddingLeft: 20, margin: 0 }}>{info.uses.map((u, i) => <li key={i} className="t-body">{u}</li>)}</ul></section>}
        {info.howItWorks && <section><div className="t-heading" style={{ marginBottom: 8 }}>How it works</div><p className="t-body">{info.howItWorks}</p></section>}
        {info.howToUse && <section><div className="t-heading" style={{ marginBottom: 8 }}>How to use it</div><p className="t-body">{info.howToUse}</p></section>}
        {c.spec.pins.length > 0 && <section><div className="t-heading" style={{ marginBottom: 8 }}>Connections</div><div className="chips">{c.spec.pins.map((pin) => <span key={pin.name} className="chip chip--outline">{pin.name}{pin.polarity ? ` (${pin.polarity})` : ""}</span>)}</div></section>}
        {mine && c.status === "unverified" && <SubmitReview id={c.id} submitted={c.submitted} />}
        {c.status === "unverified" && !mine && <div className="notice">This component has not been reviewed. Check results against what you expect.</div>}
      </div>
    </main>
  );
}
