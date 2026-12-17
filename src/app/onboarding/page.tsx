import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireProfile, getCurrencies } from "@/lib/auth/dal";
import { OnboardingWizard } from "./wizard";

export const metadata: Metadata = { title: "Set up your account" };

export default async function OnboardingPage() {
  const { profile, workspace, supabase } = await requireProfile(true);
  if (profile.onboarded_at) redirect("/home");
  const [currencies, { data: categories }] = await Promise.all([
    getCurrencies(),
    supabase.from("categories").select("id, name").eq("workspace_id", workspace.id).eq("applies_to", "expense")
      .is("parent_id", null).is("archived_at", null).order("sort_order"),
  ]);
  return (
    <main id="main" className="mx-auto w-full max-w-2xl px-4 py-8 sm:py-12">
      <p className="mb-6 text-sm text-muted">Welcome{profile.full_name ? `, ${profile.full_name.split(" ")[0]}` : ""}. A few questions so your reports fit your life. It takes about three minutes.</p>
      <OnboardingWizard fullName={profile.full_name} currencies={currencies} starterCategories={categories ?? []} />
    </main>
  );
}
