"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { publicEnv } from "@/lib/env";
import { safeNextPath } from "@/lib/safe-redirect";
import { CONSENT_VERSION } from "@/lib/reference";
import { echo, type ActionState } from "@/lib/action-state";
import { allow, clientIp, recordFailure, TOO_MANY, underFailureLimit } from "@/lib/security/rate-limit";
import { emailSchema, fieldErrors, resetPasswordSchema, signInSchema, signUpSchema, totpCodeSchema } from "@/lib/validation";

export async function signUpAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = signUpSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { fieldErrors: fieldErrors(parsed.error), values: echo(formData, ["fullName", "email"]) };
  }
  if (!(await allow("signUpIp", await clientIp()))) return { error: TOO_MANY, values: echo(formData, ["fullName", "email"]) };
  const supabase = await createClient();
  const { error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      data: { full_name: parsed.data.fullName, terms_version: CONSENT_VERSION },
      emailRedirectTo: `${publicEnv().NEXT_PUBLIC_SITE_URL}/auth/confirm?next=/onboarding`,
    },
  });
  if (error) {
    if (error.code === "weak_password") {
      return { fieldErrors: { password: [error.message] }, values: echo(formData, ["fullName", "email"]) };
    }
    if (error.code === "over_email_send_rate_limit" || error.status === 429) {
      return { error: "Too many attempts. Please wait a few minutes and try again.", values: echo(formData, ["fullName", "email"]) };
    }
    // Do not reveal whether the email is already registered.
    if (error.code !== "user_already_exists") {
      return { error: "We could not create your account. Please try again.", values: echo(formData, ["fullName", "email"]) };
    }
  }
  redirect("/check-email?reason=signup");
}

export async function signInAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = signInSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error), values: echo(formData, ["email"]) };
  const ip = await clientIp();
  const [ipOk, emailOk] = await Promise.all([underFailureLimit("signInFailIp", ip), underFailureLimit("signInFailEmail", parsed.data.email)]);
  if (!ipOk || !emailOk) return { error: TOO_MANY, values: echo(formData, ["email"]) };
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) {
    await Promise.all([recordFailure("signInFailIp", ip), recordFailure("signInFailEmail", parsed.data.email)]);
    if (error.code === "email_not_confirmed") {
      return { error: "Please confirm your email first. Check your inbox for the link.", values: echo(formData, ["email"]) };
    }
    if (error.status === 429) return { error: "Too many attempts. Please wait a few minutes.", values: echo(formData, ["email"]) };
    return { error: "Email or password is incorrect.", values: echo(formData, ["email"]) };
  }
  const next = safeNextPath(formData.get("next"));
  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal?.nextLevel === "aal2" && aal.currentLevel !== "aal2") {
    redirect(`/mfa?next=${encodeURIComponent(next)}`);
  }
  await supabase.rpc("log_user_event", { event: "auth.signed_in", details: { method: "password" } });
  redirect(next);
}

export async function forgotPasswordAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = emailSchema.safeParse(formData.get("email"));
  if (!parsed.success) return { fieldErrors: { email: ["Enter a valid email address"] } };
  const [ipOk, emailOk] = await Promise.all([allow("passwordResetIp", await clientIp()), allow("passwordResetEmail", parsed.data)]);
  if (!ipOk) return { error: TOO_MANY };
  // Over the per-email limit: send nothing more, but answer as usual so no one learns anything.
  if (!emailOk) redirect("/check-email?reason=reset");
  const supabase = await createClient();
  await supabase.auth.resetPasswordForEmail(parsed.data, {
    redirectTo: `${publicEnv().NEXT_PUBLIC_SITE_URL}/auth/confirm?next=/reset-password`,
  });
  // Same response whether or not the account exists.
  redirect("/check-email?reason=reset");
}

export async function resetPasswordAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = resetPasswordSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error) };
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims) return { error: "Your reset link has expired. Request a new one." };
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) {
    if (error.code === "same_password") return { fieldErrors: { password: ["Choose a password you have not used here before"] } };
    if (error.code === "weak_password") return { fieldErrors: { password: [error.message] } };
    if (error.code === "insufficient_aal") return { error: "Verify with your authenticator app first." };
    return { error: "We could not update your password. Please try again." };
  }
  await supabase.rpc("log_user_event", { event: "auth.password_changed", details: {} });
  redirect("/home?notice=password-updated");
}

export async function verifyMfaAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const code = totpCodeSchema.safeParse(formData.get("code"));
  if (!code.success) return { fieldErrors: { code: [code.error.issues[0].message] } };
  const supabase = await createClient();
  const { data: who } = await supabase.auth.getClaims();
  const subject = String(who?.claims?.sub ?? (await clientIp()));
  if (!(await underFailureLimit("mfaFail", subject))) return { error: TOO_MANY };
  const { data: factors, error: listError } = await supabase.auth.mfa.listFactors();
  const factor = factors?.totp.find((f) => f.status === "verified");
  if (listError || !factor) return { error: "No authenticator is set up for this account." };
  const { data: challenge, error: challengeError } = await supabase.auth.mfa.challenge({ factorId: factor.id });
  if (challengeError) return { error: "Could not start verification. Please try again." };
  const { error } = await supabase.auth.mfa.verify({ factorId: factor.id, challengeId: challenge.id, code: code.data });
  if (error) {
    await recordFailure("mfaFail", subject);
    return { fieldErrors: { code: ["That code is not valid. Check your app and try again."] } };
  }
  await supabase.rpc("log_user_event", { event: "auth.signed_in", details: { method: "password+totp" } });
  redirect(safeNextPath(formData.get("next")));
}
