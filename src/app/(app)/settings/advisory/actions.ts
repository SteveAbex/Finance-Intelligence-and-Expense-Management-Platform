"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ActionState } from "@/lib/action-state";
import { requireProfile } from "@/lib/auth/dal";
import { allow, TOO_MANY } from "@/lib/security/rate-limit";

const PURPOSES = ["budgeting", "savings", "debt", "general_review"];
const SCOPES = ["report", "report_and_transactions"];
const DAYS = [7, 14, 30];

export async function shareReviewAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase, user } = await requireProfile();
  if (!(await allow("advisoryShare", user.id))) return { error: TOO_MANY };
  const purpose = String(formData.get("purpose") ?? "");
  const scope = String(formData.get("scope") ?? "");
  const days = Number(formData.get("days"));
  const message = String(formData.get("message") ?? "").trim();
  const values = { purpose, scope, days: String(days), message };
  if (!PURPOSES.includes(purpose) || !SCOPES.includes(scope) || !DAYS.includes(days)) return { error: "Choose what you need help with, what to share and for how long.", values };
  if (message.length > 500) return { error: "Keep your message under 500 characters.", values };
  if (formData.get("confirm") !== "on") return { error: "Tick the box to confirm you want to share this.", values };
  const { error } = await supabase.rpc("grant_advisory_access", { p_purpose: purpose, p_scope: scope, p_days: days, p_message: message || undefined });
  if (error) return { error: "We could not share your review. Try again.", values };
  revalidatePath("/settings/advisory");
  return { success: "Shared. An advisor can now open your review until the date shown." };
}

export async function stopSharingAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase } = await requireProfile();
  const id = String(formData.get("grant") ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(id)) return { error: "Unknown permission." };
  const { error } = await supabase.rpc("revoke_advisory_access", { p_grant: id });
  if (error) return { error: "We could not stop sharing. Try again." };
  revalidatePath("/settings/advisory");
  redirect("/settings/advisory?notice=stopped");
}
