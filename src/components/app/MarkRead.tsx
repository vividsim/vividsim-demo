"use client";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
export default function MarkRead() {
  const router = useRouter();
  return <button className="btn btn--ghost btn--sm" onClick={async () => { await createClient().from("notifications").update({ read: true }).eq("read", false); router.refresh(); }}>Mark all read</button>;
}
