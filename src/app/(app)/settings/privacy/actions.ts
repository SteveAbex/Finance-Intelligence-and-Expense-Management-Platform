"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireProfile } from "@/lib/auth/dal";
import { createAdminClient } from "@/lib/supabase/admin";
import { CONSENT_VERSION } from "@/lib/reference";
import type { ActionState } from "@/lib/action-state";
import { allow, TOO_MANY } from "@/lib/security/rate-limit";

const OPTIONAL = ["ai_insights", "aggregate_analytics", "marketing_email"] as const;

export async function saveConsentsAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase, user } = await requireProfile();
  const { data: current } = await supabase.from("current_consents").select("purpose, granted");
  const now = new Map((current ?? []).map((c) => [c.purpose, c.granted]));
  const changes = OPTIONAL
    .map((p) => ({ purpose: p, granted: formData.get(p) === "on" }))
    .filter((c) => now.get(c.purpose) !== c.granted);
  if (changes.length === 0) return { success: "No changes." };
  const { error } = await supabase.from("consents").insert(changes.map((c) => ({ user_id: user.id, purpose: c.purpose, version: CONSENT_VERSION, granted: c.granted })));
  if (error) return { error: "Could not save your choices." };
  await supabase.rpc("log_user_event", { event: "consent.changed", details: Object.fromEntries(changes.map((c) => [c.purpose, c.granted])) });
  revalidatePath("/settings/privacy");
  return { success: "Privacy choices saved." };
}

export async function deleteAccountAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase, user } = await requireProfile();
  if (!(await allow("accountDelete", user.id))) return { error: TOO_MANY };
  const confirmEmail = String(formData.get("confirmEmail") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  if (confirmEmail !== user.email.toLowerCase()) return { fieldErrors: { confirmEmail: ["Type your email exactly to confirm"] } };
  const { error: reauth } = await supabase.auth.signInWithPassword({ email: user.email, password });
  if (reauth) return { fieldErrors: { password: ["Password is incorrect"] } };
  // Service role is used only to delete this signed-in user's own auth record; database rows cascade.
  const admin = createAdminClient();
  const { error } = await admin.auth.admin.deleteUser(user.id);
  if (error) return { error: "We could not delete your account. Please contact support." };
  await supabase.auth.signOut({ scope: "local" });
  redirect("/sign-in?notice=account-deleted");
}
