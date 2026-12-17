import { z } from "zod";
import {
  BUDGET_METHODS, CATEGORY_KINDS, COUNTRY_CODES, EMPLOYMENT_STATUSES, GOAL_TYPES, INCOME_FREQUENCIES,
  INCOME_SOURCES, NOTIFICATION_TYPES, REPORT_FREQUENCIES, TIME_ZONES, WALLET_TYPES, values,
} from "@/lib/reference";

const trimmed = (max: number, label: string) =>
  z.string().trim().min(1, `${label} is required`).max(max, `${label} must be at most ${max} characters`);

export const emailSchema = z.string().trim().toLowerCase().email("Enter a valid email address").max(254);

export const passwordSchema = z
  .string()
  .min(10, "Use at least 10 characters")
  .max(72, "Use at most 72 characters")
  .regex(/[a-z]/, "Include a lowercase letter")
  .regex(/[A-Z]/, "Include an uppercase letter")
  .regex(/\d/, "Include a number");

export const signUpSchema = z
  .object({
    fullName: trimmed(120, "Full name"),
    email: emailSchema,
    password: passwordSchema,
    acceptTerms: z.literal("on", { message: "You must accept the terms and privacy policy" }),
  });

export const signInSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Enter your password").max(72),
});

export const resetPasswordSchema = z
  .object({ password: passwordSchema, confirm: z.string() })
  .refine((v) => v.password === v.confirm, { message: "Passwords do not match", path: ["confirm"] });

export const totpCodeSchema = z.string().trim().regex(/^\d{6}$/, "Enter the 6-digit code from your app");

export const currencyCode = z.string().regex(/^[A-Z]{3}$/, "Choose a currency");

/** Decimal string as typed by the user; converted to minor units with parseMoneyToMinor once the currency is known. */
export const moneyInput = z.string().trim().max(24).regex(/^-?[\d,\s]*\.?\d*$/, "Enter a valid amount");

export const profileSchema = z.object({
  fullName: trimmed(120, "Full name"),
  countryCode: z.enum(COUNTRY_CODES, { message: "Choose your country" }),
  baseCurrency: currencyCode,
  timeZone: z.enum(TIME_ZONES, { message: "Choose a time zone" }),
  fyStartMonth: z.coerce.number().int().min(1).max(12),
  incomeFrequency: z.enum(values(INCOME_FREQUENCIES)),
  incomeSources: z.array(z.enum(values(INCOME_SOURCES))).max(8).default([]),
  employmentStatus: z.enum(values(EMPLOYMENT_STATUSES)),
  reportFrequency: z.enum(values(REPORT_FREQUENCIES)),
});

export const budgetPrefsSchema = z.object({
  budgetMethod: z.enum(values(BUDGET_METHODS)),
  monthlyBudget: moneyInput.optional().default(""),
  savingsTargetPct: z
    .union([z.literal(""), z.coerce.number().min(0, "Use 0 to 100").max(100, "Use 0 to 100")])
    .optional()
    .default(""),
});

export const walletSchema = z.object({
  name: trimmed(60, "Name"),
  type: z.enum(values(WALLET_TYPES)),
  currency: currencyCode,
  openingBalance: moneyInput.default("0"),
  openingDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date"),
  institution: z.string().trim().max(80).optional().default(""),
  monthlyRepayment: moneyInput.optional().default(""),
  interestRatePct: z.union([z.literal(""), z.coerce.number().min(0).max(1000)]).optional().default(""),
});

export const categorySchema = z.object({
  name: trimmed(60, "Name"),
  appliesTo: z.enum(values(CATEGORY_KINDS)),
  parentId: z.union([z.literal(""), z.string().uuid()]).default(""),
  essential: z.enum(["", "yes", "no"]).default(""),
  fixed: z.enum(["", "yes", "no"]).default(""),
});

export const goalSchema = z.object({
  name: trimmed(80, "Goal name"),
  type: z.enum(values(GOAL_TYPES)),
  target: moneyInput.refine((v) => v.trim() !== "", "Enter a target amount"),
  targetDate: z.union([z.literal(""), z.string().regex(/^\d{4}-\d{2}-\d{2}$/)]).default(""),
  contributionFrequency: z.enum(["weekly", "monthly"]).default("monthly"),
});

export const notificationPrefSchema = z.object({
  type: z.enum(values(NOTIFICATION_TYPES)),
  enabled: z.boolean(),
  channels: z.array(z.enum(["in_app", "email", "push"])).max(3),
  sendAt: z.union([z.literal(""), z.string().regex(/^\d{2}:\d{2}$/)]).default(""),
});

export type FieldErrors = Record<string, string[] | undefined>;

export function fieldErrors(error: z.ZodError): FieldErrors {
  const out: FieldErrors = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "_form";
    (out[key] ??= []).push(issue.message);
  }
  return out;
}

/** Parses a date input and rejects impossible dates such as 2026-02-31. */
export function isRealDate(iso: string): boolean {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}
