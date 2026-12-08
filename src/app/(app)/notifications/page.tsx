import Link from "next/link";
import type { Metadata } from "next";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { Empty } from "@/components/ui";
import { relTime } from "@/lib/time";
import { Icon } from "@/components/Icon";
import MarkRead from "@/components/app/MarkRead";
import type { NotificationRow } from "@/lib/types";

export const metadata: Metadata = { title: "Notifications" };
export const dynamic = "force-dynamic";

export default async function Notifications() {
  const p = await requireProfile();
  const sb = await createClient();
  const { data } = await sb.from("notifications").select("*").eq("user_id", p.id).order("created_at", { ascending: false }).limit(50);
  const items = (data ?? []) as NotificationRow[];
  const unread = items.filter((n) => !n.read).length;
  return (
    <main className="screen">
      <header className="page-head"><Link href="/home" className="icon-btn" aria-label="Back"><Icon name="chevronLeft" /></Link><h1 className="t-title grow">Notifications</h1>{unread > 0 && <MarkRead />}</header>
      {items.length ? (
        <div className="list">
          {items.map((n) => {
            const inner = <><span className="dot" style={{ background: n.read ? "transparent" : "var(--accent)" }} /><span className="grow"><span className="list-title">{n.title}</span>{n.body && <span className="list-sub" style={{ display: "block" }}>{n.body}</span>}<span className="t-caption t-muted">{relTime(n.created_at)}</span></span></>;
            return n.link ? <Link key={n.id} href={n.link} className="list-item">{inner}</Link> : <div key={n.id} className="list-item">{inner}</div>;
          })}
        </div>
      ) : <Empty icon="bell" title="You're all caught up" body="Review decisions and updates on your content appear here." />}
    </main>
  );
}
