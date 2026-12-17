"use server";

import { redirect } from "next/navigation";
import { requireProfile, getCurrencies } from "@/lib/auth/dal";
import { buildOnboardingPayload } from "@/lib/domain/onboarding";
import { CONSENT_VERSION, TIME_ZONES } from "@/lib/reference";
import { todayIn } from "@/lib/dates";
import type { ActionState } from "@/lib/action-state";
import type { Json } from "@/lib/database.types";

export async function completeOnboardingAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase, profile } = await requireProfile(true);
  if (profile.onboarded_at) redirect("/home");

  let raw: unknown;
  try {
    raw = JSON.parse(String(formData.get("payload") ?? ""));
  } catch {
    return { error: "Something went wrong reading the form. Please try again." };
  }
  const currencies = await getCurrencies();
  const tz = (raw as { profile?: { timeZone?: string } })?.profile?.timeZone;
  const today = todayIn(tz && (TIME_ZONES as string[]).includes(tz) ? tz : "Africa/Lagos");
  const result = buildOnboardingPayload(raw, currencies, CONSENT_VERSION, today);
  if (!result.ok) {
    return { error: "Please fix the highlighted fields.", fieldErrors: result.errors };
  }
  const { error } = await supabase.rpc("complete_onboarding", { payload: result.payload as unknown as Json });
  if (error) {
    if (error.code === "55000") redirect("/home");
    if (error.code === "23505") return { error: "Two of your accounts or categories have the same name. Rename one and try again." };
    console.error("complete_onboarding failed", { code: error.code });
    return { error: "We could not save your setup. Please try again." };
  }
  redirect("/home?notice=welcome");
}
