"use client";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { useToast } from "@/components/Toast";

export default function FollowButton({ type, id, following }: { type: "institution" | "user" | "community"; id: string; following: boolean }) {
  const [on, setOn] = useState(following);
  const toast = useToast();
  async function toggle() {
    const sb = createClient();
    const { data } = await sb.auth.getUser();
    if (!data.user) return;
    const next = !on; setOn(next);
    const { error } = next ? await sb.from("follows").upsert({ user_id: data.user.id, target_type: type, target_id: id }) : await sb.from("follows").delete().eq("user_id", data.user.id).eq("target_type", type).eq("target_id", id);
    if (error) { setOn(!next); toast("Could not update", true); }
  }
  return <button className={`btn btn--sm ${on ? "btn--soft" : "btn--primary"}`} onClick={toggle} aria-pressed={on}>{on ? (type === "community" ? "Joined" : "Following") : (type === "community" ? "Join" : "Follow")}</button>;
}
