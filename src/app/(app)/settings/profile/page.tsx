import type { Metadata } from "next";
import { Card, PageHeader } from "@/components/ui";
import { requireProfile, getCurrencies } from "@/lib/auth/dal";
import { minorToInput } from "@/lib/money";
import { ProfileForm } from "./profile-form";

export const metadata: Metadata = { title: "Profile" };

export default async function ProfilePage() {
  const { profile, user } = await requireProfile();
  const currencies = await getCurrencies();
  const base = currencies.find((c) => c.code === profile.base_currency);
  return (
    <>
      <PageHeader title="Profile" description="Personal details and financial preferences." />
      <Card>
        <ProfileForm currencies={currencies} values={{
          fullName: profile.full_name, email: user.email, countryCode: profile.country_code ?? "NG",
          baseCurrency: profile.base_currency ?? "NGN", timeZone: profile.time_zone, fyStartMonth: profile.fy_start_month,
          incomeFrequency: profile.income_frequency ?? "monthly", incomeSources: profile.income_sources,
          employmentStatus: profile.employment_status ?? "employed", reportFrequency: profile.report_frequency,
          budgetMethod: profile.budget_method ?? "none",
          monthlyBudget: profile.monthly_budget_minor != null && base ? minorToInput(profile.monthly_budget_minor, base.minor_units) : "",
          savingsTargetPct: profile.savings_target_pct != null ? String(profile.savings_target_pct) : "",
          theme: profile.theme,
        }} />
      </Card>
    </>
  );
}
