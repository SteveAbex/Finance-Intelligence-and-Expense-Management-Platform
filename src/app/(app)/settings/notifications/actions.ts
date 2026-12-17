"use server";

import { revalidatePath } from "next/cache";
import { requireProfile } from "@/lib/auth/dal";
import { NOTIFICATION_TYPES } from "@/lib/reference";
import { notificationPrefSchema } from "@/lib/validation";
import type { ActionState } from "@/lib/action-state";

export async function saveNotificationsAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase, user } = await requireProfile();
  const rows = [];
  for (const t of NOTIFICATION_TYPES) {
    const parsed = notificationPrefSchema.safeParse({
      type: t.value,
      enabled: formData.get(`${t.value}.enabled`) === "on",
      channels: ["in_app", ...formData.getAll(`${t.value}.channels`)],
      sendAt: String(formData.get(`${t.value}.sendAt`) ?? ""),
    });
    if (!parsed.success) return { error: `Check the settings for “${t.label}”.` };
    rows.push(parsed.data);
  }
  const results = await Promise.all(rows.map((r) =>
    supabase.from("notification_preferences")
      .update({ enabled: r.enabled, channels: [...new Set(r.channels)], send_at: r.sendAt || null, updated_at: new Date().toISOString() })
      .eq("user_id", user.id).eq("type", r.type),
  ));
  if (results.some((r) => r.error)) return { error: "We could not save your notification settings." };
  revalidatePath("/settings/notifications");
  return { success: "Notification settings saved." };
}
