import { z } from "zod";
import { parseMoneyToMinor, MoneyParseError } from "@/lib/money";
import {
  budgetPrefsSchema, currencyCode, fieldErrors, isRealDate, moneyInput, profileSchema, type FieldErrors,
} from "@/lib/validation";
import { GOAL_TYPES, NOTIFICATION_TYPES, WALLET_TYPES, values } from "@/lib/reference";

const walletRow = z.object({
  name: z.string().trim().min(1, "Name the account").max(60),
  type: z.enum(values(WALLET_TYPES)),
  currency: currencyCode,
  openingBalance: moneyInput,
  monthlyRepayment: moneyInput.optional().default(""),
  interestRatePct: z.string().trim().max(8).optional().default(""),
});

const goalRow = z.object({
  name: z.string().trim().min(1, "Name the goal").max(80),
  type: z.enum(values(GOAL_TYPES)),
  target: moneyInput,
  targetDate: z.string().optional().default(""),
});

export const onboardingInputSchema = z.object({
  profile: profileSchema,
  budget: budgetPrefsSchema,
  wallets: z.array(walletRow).min(1, "Add at least one account").max(20),
  archiveCategoryIds: z.array(z.string().uuid()).max(100).default([]),
  customCategories: z.array(z.string().trim().max(60, "Use at most 60 characters")).max(10).default([]).transform((a) => a.filter(Boolean)),
  goals: z.array(goalRow).max(10).default([]),
  notifications: z.array(z.object({ type: z.enum(values(NOTIFICATION_TYPES)), enabled: z.boolean(), channels: z.array(z.enum(["in_app", "email", "push"])) })).default([]),
  consents: z.object({ ai_insights: z.boolean(), aggregate_analytics: z.boolean(), marketing_email: z.boolean() }),
});

export type OnboardingInput = z.input<typeof onboardingInputSchema>;

type Currency = { code: string; minor_units: number };

export type OnboardingPayload = {
  profile: Record<string, unknown>;
  wallets: Record<string, unknown>[];
  archive_category_ids: string[];
  custom_categories: string[];
  goals: Record<string, unknown>[];
  notifications: { type: string; enabled: boolean; channels: string[] }[];
  consents: Record<string, boolean>;
  consent_version: string;
};

/**
 * Validates raw onboarding input and converts every amount to integer minor units of its currency.
 * Returns field errors keyed by path (e.g. "wallets.0.openingBalance") for the form.
 */
export function buildOnboardingPayload(
  raw: unknown,
  currencies: Currency[],
  consentVersion: string,
  today: string,
): { ok: true; payload: OnboardingPayload } | { ok: false; errors: FieldErrors } {
  const parsed = onboardingInputSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, errors: fieldErrors(parsed.error) };
  const input = parsed.data;
  const errors: FieldErrors = {};
  const byCode = new Map(currencies.map((c) => [c.code, c]));
  const base = byCode.get(input.profile.baseCurrency);
  if (!base) errors["profile.baseCurrency"] = ["Choose a supported currency"];

  const money = (path: string, value: string, currency: Currency | undefined, opts: { required?: boolean; allowNegative?: boolean } = {}) => {
    if (!currency) return null;
    if (value.trim() === "") {
      if (opts.required) errors[path] = ["Enter an amount"];
      return null;
    }
    try {
      return parseMoneyToMinor(value, currency.minor_units, { allowNegative: opts.allowNegative }).toString();
    } catch (e) {
      errors[path] = [e instanceof MoneyParseError ? e.message : "Enter a valid amount"];
      return null;
    }
  };

  const names = new Set<string>();
  const wallets = input.wallets.map((w, i) => {
    const cur = byCode.get(w.currency);
    if (!cur) errors[`wallets.${i}.currency`] = ["Choose a supported currency"];
    const key = w.name.toLowerCase();
    if (names.has(key)) errors[`wallets.${i}.name`] = ["Each account needs a different name"];
    names.add(key);
    const isLiability = w.type === "loan" || w.type === "credit_card";
    let rate: number | null = null;
    if (w.interestRatePct.trim() !== "") {
      rate = Number(w.interestRatePct);
      if (!Number.isFinite(rate) || rate < 0 || rate > 1000) errors[`wallets.${i}.interestRatePct`] = ["Use a rate between 0 and 1000"];
    }
    return {
      name: w.name,
      type: w.type,
      currency: w.currency,
      opening_balance_minor: money(`wallets.${i}.openingBalance`, w.openingBalance || "0", cur, { allowNegative: !isLiability }) ?? "0",
      opening_date: today,
      monthly_repayment_minor: isLiability ? money(`wallets.${i}.monthlyRepayment`, w.monthlyRepayment, cur) : null,
      interest_rate_pct: isLiability ? rate : null,
    };
  });

  const goals = input.goals.map((g, i) => {
    if (g.targetDate && (!/^\d{4}-\d{2}-\d{2}$/.test(g.targetDate) || !isRealDate(g.targetDate))) {
      errors[`goals.${i}.targetDate`] = ["Choose a valid date"];
    } else if (g.targetDate && g.targetDate <= today) {
      errors[`goals.${i}.targetDate`] = ["Choose a date in the future"];
    }
    const target = money(`goals.${i}.target`, g.target, base, { required: true });
    if (target === "0") errors[`goals.${i}.target`] = ["Target must be more than zero"];
    return { name: g.name, type: g.type, target_minor: target, target_date: g.targetDate || null, contribution_frequency: "monthly" };
  });

  const monthlyBudget = money("budget.monthlyBudget", input.budget.monthlyBudget ?? "", base);
  const custom = [...new Set(input.customCategories.map((c) => c.trim()).filter(Boolean))];

  if (Object.keys(errors).length > 0) return { ok: false, errors };

  return {
    ok: true,
    payload: {
      profile: {
        full_name: input.profile.fullName,
        country_code: input.profile.countryCode,
        base_currency: input.profile.baseCurrency,
        time_zone: input.profile.timeZone,
        fy_start_month: input.profile.fyStartMonth,
        income_frequency: input.profile.incomeFrequency,
        income_sources: input.profile.incomeSources,
        employment_status: input.profile.employmentStatus,
        report_frequency: input.profile.reportFrequency,
        budget_method: input.budget.budgetMethod,
        monthly_budget_minor: monthlyBudget,
        savings_target_pct: input.budget.savingsTargetPct === "" ? null : input.budget.savingsTargetPct,
      },
      wallets,
      archive_category_ids: input.archiveCategoryIds,
      custom_categories: custom,
      goals,
      notifications: input.notifications,
      consents: input.consents,
      consent_version: consentVersion,
    },
  };
}
