import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Card } from "@/components/ui";
import { createClient } from "@/lib/supabase/server";
import { MfaForm } from "../forms";
import { safeNextPath } from "@/lib/safe-redirect";

export const metadata: Metadata = { title: "Two-step verification" };

export default async function MfaPage({ searchParams }: PageProps<"/mfa">) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) redirect("/sign-in");
  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  const { next } = await searchParams;
  if (aal?.currentLevel === "aal2" || aal?.nextLevel !== "aal2") redirect(safeNextPath(next));
  return (
    <Card>
      <h1 className="text-xl font-semibold">Two-step verification</h1>
      <p className="mb-6 mt-1 text-sm text-muted">Enter the code from your authenticator app.</p>
      <MfaForm next={typeof next === "string" ? next : undefined} />
      <form action="/auth/sign-out" method="post" className="mt-4 text-center">
        <button className="text-sm font-medium text-muted hover:text-text">Sign out</button>
      </form>
    </Card>
  );
}
