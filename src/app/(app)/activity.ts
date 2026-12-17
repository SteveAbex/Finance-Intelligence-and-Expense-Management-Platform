"use server";

import { requireUser } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";

const AREAS = ["home", "transactions", "budgets", "goals", "insights", "reports", "settings"] as const;

/** Records that the signed-in user opened an area today (once per area per day). */
export async function recordActivityAction(area: string) {
  if (!(AREAS as readonly string[]).includes(area)) return;
  await requireUser();
  const supabase = await createClient();
  await supabase.rpc("record_activity", { p_area: area });
}
