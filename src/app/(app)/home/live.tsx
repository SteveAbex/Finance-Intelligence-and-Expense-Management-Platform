"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { browserClient } from "@/lib/supabase/client";

/**
 * Keeps the dashboard current without a manual refresh: re-renders when this workspace's transactions
 * or accounts change on any device (Supabase Realtime, filtered by row-level security), and when the
 * tab becomes visible again.
 */
export function LiveRefresh({ workspaceId }: { workspaceId: string }) {
  const router = useRouter();
  const [status, setStatus] = useState<"connecting" | "live" | "offline">("connecting");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const refresh = () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => router.refresh(), 400);
    };
    const supabase = browserClient();
    let cancelled = false;
    let channel: ReturnType<typeof supabase.channel> | null = null;
    // Realtime must join with the user's token (not the anonymous key) so row-level security lets events through.
    void supabase.auth.getSession().then(async ({ data }) => {
      if (cancelled) return;
      if (!data.session) {
        setStatus("offline");
        return;
      }
      await supabase.realtime.setAuth(data.session.access_token);
      if (cancelled) return;
      channel = supabase
        .channel(`ledger:${workspaceId}`)
        .on("postgres_changes", { event: "*", schema: "public", table: "transactions", filter: `workspace_id=eq.${workspaceId}` }, refresh)
        .on("postgres_changes", { event: "*", schema: "public", table: "wallets", filter: `workspace_id=eq.${workspaceId}` }, refresh)
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "alerts", filter: `workspace_id=eq.${workspaceId}` }, refresh)
        .subscribe((s) => setStatus(s === "SUBSCRIBED" ? "live" : s === "CHANNEL_ERROR" || s === "TIMED_OUT" || s === "CLOSED" ? "offline" : "connecting"));
    });
    const onVisible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", refresh);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", refresh);
      if (timer.current) clearTimeout(timer.current);
      cancelled = true;
      if (channel) void supabase.removeChannel(channel);
    };
  }, [router, workspaceId]);

  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-muted" data-live-status={status}>
      <span aria-hidden className={`inline-block size-2 rounded-full ${status === "live" ? "bg-success" : status === "offline" ? "bg-danger" : "bg-border"}`} />
      {status === "live" ? "Live" : status === "offline" ? "Updates paused" : "Connecting…"}
    </span>
  );
}
