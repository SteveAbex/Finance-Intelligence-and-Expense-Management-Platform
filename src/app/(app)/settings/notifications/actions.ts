"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getCurrencies, requireProfile } from "@/lib/auth/dal";
import type { ActionState } from "@/lib/action-state";
import { MoneyParseError, parseMoneyToMinor } from "@/lib/money";
import { NOTIFICATION_TYPES } from "@/lib/reference";
import { notificationPrefSchema } from "@/lib/validation";

const THRESHOLD_TYPES = new Set(["daily_summary", "unusual_transaction"]);
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

export async function saveNotificationsAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase, user, workspace } = await requireProfile();
  const cur = (await getCurrencies()).find((c) => c.code === workspace.base_currency);
  const rows = [];
  for (const t of NOTIFICATION_TYPES) {
    const parsed = notificationPrefSchema.safeParse({
      type: t.value,
      enabled: formData.get(`${t.value}.enabled`) === "on",
      channels: ["in_app", ...formData.getAll(`${t.value}.channels`)],
      sendAt: String(formData.get(`${t.value}.sendAt`) ?? ""),
    });
    if (!parsed.success) return { error: `Check the settings for “${t.label}”.` };
    let threshold: number | null = null;
    const raw = String(formData.get(`${t.value}.threshold`) ?? "").trim();
    if (THRESHOLD_TYPES.has(t.value) && raw !== "") {
      try {
        threshold = Number(parseMoneyToMinor(raw, cur?.minor_units ?? 2));
      } catch (e) {
        return { error: `${t.label}: ${e instanceof MoneyParseError ? e.message : "enter a valid amount"}.` };
      }
    }
    rows.push({ ...parsed.data, threshold });
  }
  const quietStart = time.safeParse(formData.get("quietStart"));
  const quietEnd = time.safeParse(formData.get("quietEnd"));
  if (!quietStart.success || !quietEnd.success) return { error: "Enter quiet hours as times, for example 22:00 and 07:00." };

  const results = await Promise.all([
    ...rows.map((r) =>
      supabase.from("notification_preferences")
        .update({ enabled: r.enabled, channels: [...new Set(r.channels)], send_at: r.sendAt || null, threshold_minor: r.threshold, updated_at: new Date().toISOString() })
        .eq("user_id", user.id).eq("type", r.type),
    ),
    supabase.from("profiles").update({ quiet_hours_start: quietStart.data, quiet_hours_end: quietEnd.data, discreet_notifications: formData.get("discreet") === "on" }).eq("user_id", user.id),
  ]);
  if (results.some((r) => r.error)) return { error: "We could not save your notification settings." };
  revalidatePath("/settings/notifications");
  return { success: "Notification settings saved." };
}

const SubSchema = z.object({
  endpoint: z.string().url().startsWith("https://").max(1000),
  keys: z.object({ p256dh: z.string().min(10).max(200), auth: z.string().min(8).max(100) }),
});

/** Saves this browser's push subscription for the signed-in user. */
export async function savePushSubscriptionAction(sub: unknown, userAgent: string): Promise<{ ok: boolean }> {
  const parsed = SubSchema.safeParse(sub);
  if (!parsed.success) return { ok: false };
  const { supabase, user } = await requireProfile();
  await supabase.from("push_subscriptions").delete().eq("user_id", user.id).eq("endpoint", parsed.data.endpoint);
  const { error } = await supabase.from("push_subscriptions").insert({
    user_id: user.id, endpoint: parsed.data.endpoint, p256dh: parsed.data.keys.p256dh, auth: parsed.data.keys.auth, user_agent: userAgent.slice(0, 300),
  });
  revalidatePath("/settings/notifications");
  return { ok: !error };
}

export async function removePushSubscriptionAction(endpoint: string): Promise<{ ok: boolean }> {
  const { supabase, user } = await requireProfile();
  const { error } = await supabase.from("push_subscriptions").delete().eq("user_id", user.id).eq("endpoint", String(endpoint).slice(0, 1000));
  revalidatePath("/settings/notifications");
  return { ok: !error };
}
