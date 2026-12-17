import type { Metadata } from "next";
import { Card, PageHeader } from "@/components/ui";
import { requireProfile } from "@/lib/auth/dal";
import { NotificationsForm } from "./form";

export const metadata: Metadata = { title: "Notifications" };

export default async function NotificationsPage() {
  const { supabase, user } = await requireProfile();
  const { data } = await supabase.from("notification_preferences").select("type, enabled, channels, send_at").eq("user_id", user.id);
  return (
    <>
      <PageHeader title="Notifications" description="Choose what you hear about, how and when." />
      <Card><NotificationsForm prefs={data ?? []} /></Card>
    </>
  );
}
