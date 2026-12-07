"use client";
import { useState } from "react";
import { Icon } from "@/components/Icon";
import { createClient } from "@/lib/supabase/client";
import { useToast } from "@/components/Toast";

export default function SaveButton({ type, id, saved }: { type: "curriculum" | "course" | "component"; id: string; saved: boolean }) {
  const [on, setOn] = useState(saved);
  const toast = useToast();
  async function toggle() {
    const sb = createClient();
    const { data } = await sb.auth.getUser();
    if (!data.user) return;
    const next = !on; setOn(next);
    const q = next ? sb.from("library_items").upsert({ user_id: data.user.id, item_type: type, item_id: id }) : sb.from("library_items").delete().eq("user_id", data.user.id).eq("item_type", type).eq("item_id", id);
    const { error } = await q;
    if (error) { setOn(!next); toast("Could not update your library", true); }
  }
  return <button className={`btn btn--sm ${on ? "btn--soft" : "btn--ghost"}`} onClick={toggle} aria-pressed={on}><Icon name="bookmark" size={16} /> {on ? "Saved" : "Save"}</button>;
}
