import type { Metadata } from "next";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { Empty } from "@/components/ui";
import SchoolManager from "@/components/admin/SchoolManager";
import type { Institution } from "@/lib/types";

export const metadata: Metadata = { title: "Schools" };
export const dynamic = "force-dynamic";

export default async function Schools() {
  await requireStaff();
  const sb = await createClient();
  const { data } = await sb.from("institutions").select("*").order("name");
  const rows = (data ?? []) as Institution[];
  return (
    <div className="stack-lg">
      <h1 className="t-title">Schools</h1>
      <SchoolManager items={rows} />
      {!rows.length && <Empty icon="library" title="No schools yet" body="Add the schools whose students will use the platform." />}
    </div>
  );
}
