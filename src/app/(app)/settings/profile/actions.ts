"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { requireProfile, getCurrencies } from "@/lib/auth/dal";
import { parseMoneyToMinor, MoneyParseError } from "@/lib/money";
import { budgetPrefsSchema, fieldErrors, profileSchema } from "@/lib/validation";
import type { ActionState } from "@/lib/action-state";

export async function updateProfileAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase, user } = await requireProfile();
  const raw = { ...Object.fromEntries(formData), incomeSources: formData.getAll("incomeSources") };
  const p = profileSchema.safeParse(raw);
  const b = budgetPrefsSchema.safeParse(raw);
  const theme = String(formData.get("theme") ?? "system");
  if (!p.success || !b.success) {
    return { fieldErrors: { ...(p.success ? {} : fieldErrors(p.error)), ...(b.success ? {} : fieldErrors(b.error)) } };
  }
  if (!["system", "light", "dark"].includes(theme)) return { fieldErrors: { theme: ["Choose a theme"] } };
  const currency = (await getCurrencies()).find((c) => c.code === p.data.baseCurrency);
  if (!currency) return { fieldErrors: { baseCurrency: ["Choose a supported currency"] } };
  let monthly: number | null = null;
  try {
    monthly = b.data.monthlyBudget ? Number(parseMoneyToMinor(b.data.monthlyBudget, currency.minor_units)) : null;
  } catch (e) {
    return { fieldErrors: { monthlyBudget: [e instanceof MoneyParseError ? e.message : "Enter a valid amount"] } };
  }
  const { error } = await supabase.from("profiles").update({
    full_name: p.data.fullName,
    country_code: p.data.countryCode,
    base_currency: p.data.baseCurrency,
    time_zone: p.data.timeZone,
    fy_start_month: p.data.fyStartMonth,
    income_frequency: p.data.incomeFrequency,
    income_sources: p.data.incomeSources,
    employment_status: p.data.employmentStatus,
    report_frequency: p.data.reportFrequency,
    budget_method: b.data.budgetMethod,
    monthly_budget_minor: monthly,
    savings_target_pct: b.data.savingsTargetPct === "" ? null : b.data.savingsTargetPct,
    theme: theme as "system" | "light" | "dark",
  }).eq("user_id", user.id);
  if (error) return { error: "We could not save your profile. Please try again." };
  (await cookies()).set("theme", theme, { path: "/", sameSite: "lax", httpOnly: false, maxAge: 60 * 60 * 24 * 365, secure: process.env.NODE_ENV === "production" });
  await supabase.rpc("log_user_event", { event: "profile.updated", details: {} });
  revalidatePath("/", "layout");
  return { success: "Profile saved." };
}
