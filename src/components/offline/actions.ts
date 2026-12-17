"use server";

import { createClient } from "@/lib/supabase/server";

/** Removes this device's push subscription before sign-out. Never redirects, so it is safe on any page. */
export async function forgetPushDeviceAction(endpoint: string): Promise<void> {
  if (typeof endpoint !== "string" || !endpoint.startsWith("https://")) return;
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return;
  await supabase.from("push_subscriptions").delete().eq("user_id", data.user.id).eq("endpoint", endpoint.slice(0, 1000));
}
