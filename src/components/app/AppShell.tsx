"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "@/components/Icon";

const TABS: { href: string; label: string; icon: IconName }[] = [
  { href: "/home", label: "Home", icon: "home" },
  { href: "/lab", label: "Lab", icon: "lab" },
  { href: "/library", label: "Library", icon: "library" },
  { href: "/profile", label: "Profile", icon: "profile" },
];

export default function AppShell({ children, active }: { children: React.ReactNode; active: { id: string; title: string } | null }) {
  const path = usePathname();
  return (
    <div className="shell">
      {children}
      {active && path !== "/home" && (
        <Link href={`/lab/${active.id}`} className="btn btn--primary fab-continue" aria-label={`Continue ${active.title}`}><Icon name="play" /> Continue</Link>
      )}
      <nav className="bottom-nav" aria-label="Main">
        <div className="bottom-nav__inner">
          {TABS.map((t) => (
            <Link key={t.href} href={t.href} className="nav-item" aria-current={path === t.href || path.startsWith(t.href + "/") ? "page" : undefined}><Icon name={t.icon} />{t.label}</Link>
          ))}
        </div>
      </nav>
    </div>
  );
}
