"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "@/components/Icon";
import { BRAND } from "@/config/brand";

const ALL: { href: string; label: string; icon: IconName; staff?: boolean }[] = [
  { href: "/admin", label: "Overview", icon: "dashboard", staff: true },
  { href: "/admin/review", label: "Review queue", icon: "check" },
  { href: "/admin/reports", label: "Reports", icon: "flag", staff: true },
  { href: "/admin/users", label: "Users and roles", icon: "users", staff: true },
  { href: "/admin/library", label: "Component library", icon: "cube", staff: true },
  { href: "/admin/schools", label: "Schools", icon: "library", staff: true },
  { href: "/admin/audit", label: "Audit log", icon: "list", staff: true },
];

export default function AdminNav({ staff, name }: { staff: boolean; name: string }) {
  const path = usePathname();
  return (
    <aside className="admin__side" aria-label="Staff navigation">
      <div className="t-heading" style={{ padding: "0 12px 12px" }}>{BRAND.name} staff</div>
      {ALL.filter((l) => staff || !l.staff).map((l) => (
        <Link key={l.href} href={l.href} className="admin__link" aria-current={(l.href === "/admin" ? path === "/admin" : path.startsWith(l.href)) ? "page" : undefined}><Icon name={l.icon} />{l.label}</Link>
      ))}
      <span style={{ flex: 1 }} />
      <Link href="/home" className="admin__link"><Icon name="chevronLeft" />Back to app</Link>
      <div className="t-caption t-muted" style={{ padding: "4px 12px" }}>{name}</div>
    </aside>
  );
}
