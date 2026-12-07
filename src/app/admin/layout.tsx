import type { Metadata } from "next";
import "@/styles/app.css";
import { requireReviewer, isStaff } from "@/lib/auth";
import AdminNav from "@/components/admin/AdminNav";
import { BRAND } from "@/config/brand";

export const metadata: Metadata = { title: { default: "Staff", template: `%s · Staff · ${BRAND.name}` }, robots: { index: false, follow: false } };

/** Reviewers and staff may enter. Every page other than /admin/review additionally calls requireStaff(). */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const p = await requireReviewer();
  return (
    <div className="admin">
      <AdminNav staff={isStaff(p)} name={p.name} />
      <main className="admin__main">{children}</main>
    </div>
  );
}
