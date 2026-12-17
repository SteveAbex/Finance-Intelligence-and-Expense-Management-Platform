import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type SessionUser = { id: string; email: string; aal: string };

/** Verifies the session JWT on the server. Redirects to sign-in when there is none. */
export const requireUser = cache(async (): Promise<SessionUser> => {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (error || !claims?.sub) redirect("/sign-in");
  return { id: claims.sub, email: String(claims.email ?? ""), aal: String(claims.aal ?? "aal1") };
});

/** Loads the signed-in user's profile and personal workspace; sends un-onboarded users to onboarding. */
export const requireProfile = cache(async (allowIncomplete: boolean = false) => {
  const user = await requireUser();
  const supabase = await createClient();
  const [{ data: profile }, { data: workspace }] = await Promise.all([
    supabase.from("profiles").select("*").eq("user_id", user.id).maybeSingle(),
    supabase.from("workspaces").select("id, name, base_currency").eq("created_by", user.id).eq("kind", "personal").maybeSingle(),
  ]);
  if (!profile || !workspace) {
    // RLS hides rows when MFA step-up is pending; the proxy normally catches this first.
    redirect("/mfa");
  }
  if (!profile.onboarded_at && !allowIncomplete) redirect("/onboarding");
  return { user, profile, workspace, supabase };
});

export async function getCurrencies() {
  const supabase = await createClient();
  const { data, error } = await supabase.from("currencies").select("code, name, symbol, minor_units").order("code");
  if (error) throw new Error("Could not load currencies");
  return data;
}
