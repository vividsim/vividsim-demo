import type { Metadata } from "next";
import { requireProfile } from "@/lib/auth";
import NewCurriculum from "@/components/app/NewCurriculum";

export const metadata: Metadata = { title: "Create curriculum" };
export default async function Page() {
  const p = await requireProfile();
  return <main className="screen"><NewCurriculum hasSchool={!!p.institution_id} department={p.department} level={p.level} institutionId={p.institution_id} /></main>;
}
