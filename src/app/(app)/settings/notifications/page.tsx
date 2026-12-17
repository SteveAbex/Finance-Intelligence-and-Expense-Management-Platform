import type { Metadata } from "next";
import { Card, PageHeader } from "@/components/ui";
import { getCurrencies, requireProfile } from "@/lib/auth/dal";
import { minorToInput } from "@/lib/money";
import { NotificationsForm } from "./form";
import { PushToggle } from "./push-toggle";

export const metadata: Metadata = { title: "Notifications" };

const REASON: Record<string, string> = {
  below_threshold: "below your threshold", nothing_to_report: "nothing to report", no_device: "no device set up for push",
  daily_cap: "daily push limit reached", no_email: "email not available", email_not_configured: "email not set up", push_not_configured: "push not set up",
};

export default async function NotificationsPage() {
  const { supabase, user, profile, workspace } = await requireProfile();
  const [{ data }, { data: history }, currencies] = await Promise.all([
    supabase.from("notification_preferences").select("type, enabled, channels, send_at, threshold_minor").eq("user_id", user.id),
    supabase.from("notifications").select("id, channel, status, reason, title, created_at").eq("user_id", user.id).order("created_at", { ascending: false }).limit(15),
    getCurrencies(),
  ]);
  const cur = currencies.find((c) => c.code === workspace.base_currency);
  const prefs = (data ?? []).map((p) => ({ ...p, threshold: p.threshold_minor === null ? "" : minorToInput(p.threshold_minor, cur?.minor_units ?? 2) }));
  return (
    <>
      <PageHeader title="Notifications" description="Choose what you hear about, how and when." />
      <div className="flex flex-col gap-6">
        <Card>
          <NotificationsForm prefs={prefs} quiet={{ start: profile.quiet_hours_start.slice(0, 5), end: profile.quiet_hours_end.slice(0, 5), discreet: profile.discreet_notifications }} currencySymbol={cur?.symbol ?? cur?.code ?? ""} />
        </Card>
        <Card aria-labelledby="push-h">
          <h2 id="push-h" className="mb-2 font-semibold">Push notifications on this device</h2>
          <PushToggle vapidKey={process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || null} />
        </Card>
        <Card aria-labelledby="history-h">
          <h2 id="history-h" className="mb-2 font-semibold">Recent emails and push notifications</h2>
          {(history ?? []).length === 0 ? (
            <p className="text-sm text-muted">Nothing sent yet.</p>
          ) : (
            <ul className="divide-y divide-border text-sm" data-testid="notification-history">
              {history!.map((h) => (
                <li key={h.id} className="flex flex-wrap justify-between gap-2 py-2">
                  <span>{h.title}</span>
                  <span className="text-muted">
                    {h.channel === "email" ? "Email" : "Push"} · {h.status === "sent" ? "sent" : h.status === "skipped" ? `not sent (${REASON[h.reason ?? ""] ?? h.reason})` : "failed"} ·{" "}
                    {new Date(h.created_at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: profile.time_zone ?? "Africa/Lagos" })}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
