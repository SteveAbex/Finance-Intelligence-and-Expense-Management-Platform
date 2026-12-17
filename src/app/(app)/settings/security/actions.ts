"use server";

import { allow, TOO_MANY } from "@/lib/security/rate-limit";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireProfile } from "@/lib/auth/dal";
import { fieldErrors, passwordSchema, totpCodeSchema } from "@/lib/validation";
import type { ActionState } from "@/lib/action-state";

export type EnrollState = ActionState & { factorId?: string; qr?: string; secret?: string };

export async function startEnrollAction(): Promise<EnrollState> {
  const { supabase } = await requireProfile();
  // Remove any half-finished enrolment so the user can retry cleanly.
  const { data: factors } = await supabase.auth.mfa.listFactors();
  for (const f of factors?.all ?? []) {
    if (f.status === "unverified") await supabase.auth.mfa.unenroll({ factorId: f.id });
  }
  if (factors?.totp.some((f) => f.status === "verified")) return { error: "Two-step verification is already on." };
  const { data, error } = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: "Authenticator app" });
  if (error || !data) return { error: "Could not start setup. Please try again." };
  return { factorId: data.id, qr: data.totp.qr_code, secret: data.totp.secret };
}

export async function verifyEnrollAction(_prev: EnrollState, formData: FormData): Promise<EnrollState> {
  const { supabase } = await requireProfile();
  const factorId = z.string().uuid().safeParse(formData.get("factorId"));
  const code = totpCodeSchema.safeParse(formData.get("code"));
  const keep = { factorId: String(formData.get("factorId")), qr: String(formData.get("qr")), secret: String(formData.get("secret")) };
  if (!factorId.success) return { error: "Setup expired. Start again." };
  if (!code.success) return { ...keep, fieldErrors: { code: [code.error.issues[0].message] } };
  const { data: challenge, error: cErr } = await supabase.auth.mfa.challenge({ factorId: factorId.data });
  if (cErr) return { ...keep, error: "Could not verify. Please try again." };
  const { error } = await supabase.auth.mfa.verify({ factorId: factorId.data, challengeId: challenge.id, code: code.data });
  if (error) return { ...keep, fieldErrors: { code: ["That code is not valid. Check the time on your phone and try again."] } };
  await supabase.rpc("log_user_event", { event: "auth.mfa_enrolled", details: {} });
  revalidatePath("/settings/security");
  return { success: "Two-step verification is now on." };
}

export async function removeFactorAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase, user } = await requireProfile();
  if (user.aal !== "aal2") return { error: "Verify with your authenticator app first." };
  const factorId = z.string().uuid().safeParse(formData.get("factorId"));
  if (!factorId.success) return { error: "Factor not found." };
  const { error } = await supabase.auth.mfa.unenroll({ factorId: factorId.data });
  if (error) return { error: "Could not turn off two-step verification." };
  await supabase.rpc("log_user_event", { event: "auth.mfa_removed", details: {} });
  // Refresh so the session drops back to aal1 without the factor.
  await supabase.auth.refreshSession();
  revalidatePath("/settings/security");
  return { success: "Two-step verification is off." };
}

const changePasswordSchema = z.object({ current: z.string().min(1, "Enter your current password"), password: passwordSchema, confirm: z.string() })
  .refine((v) => v.password === v.confirm, { message: "Passwords do not match", path: ["confirm"] });

export async function changePasswordAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase, user } = await requireProfile();
  if (!(await allow("passwordChange", user.id))) return { error: TOO_MANY };
  const parsed = changePasswordSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error) };
  const { error: reauth } = await supabase.auth.signInWithPassword({ email: user.email, password: parsed.data.current });
  if (reauth) return { fieldErrors: { current: ["Current password is incorrect"] } };
  // Signing in again resets the session to aal1; users with MFA must step up before changing the password.
  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal?.nextLevel === "aal2" && aal.currentLevel !== "aal2") {
    return { error: "Enter a code from your authenticator app to continue.", success: undefined };
  }
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) {
    if (error.code === "same_password") return { fieldErrors: { password: ["Choose a different password"] } };
    if (error.code === "weak_password") return { fieldErrors: { password: [error.message] } };
    return { error: "Could not change your password. Please try again." };
  }
  await supabase.rpc("log_user_event", { event: "auth.password_changed", details: {} });
  return { success: "Password changed." };
}
