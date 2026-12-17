import { createHash } from "node:crypto";
import { z } from "zod";
import { MoneyParseError, parseMoneyToMinor } from "@/lib/money";
import { isRealDate, moneyInput, type FieldErrors } from "@/lib/validation";

export const TRANSACTION_KINDS = [
  { value: "expense", label: "Expense", wallets: "from" },
  { value: "income", label: "Income", wallets: "to" },
  { value: "transfer", label: "Transfer between my accounts", wallets: "both" },
  { value: "savings_contribution", label: "Savings contribution", wallets: "both" },
  { value: "investment", label: "Investment", wallets: "both" },
  { value: "debt_repayment", label: "Debt repayment", wallets: "both" },
  { value: "debt_drawdown", label: "Loan received", wallets: "both" },
  { value: "refund", label: "Refund", wallets: "to" },
  { value: "adjustment", label: "Balance adjustment", wallets: "one" },
] as const;

export type TransactionKind = (typeof TRANSACTION_KINDS)[number]["value"];

export const PAYMENT_METHODS = [
  { value: "cash", label: "Cash" },
  { value: "card", label: "Card" },
  { value: "bank_transfer", label: "Bank transfer" },
  { value: "pos", label: "POS" },
  { value: "ussd", label: "USSD" },
  { value: "mobile_money", label: "Mobile money" },
  { value: "direct_debit", label: "Direct debit" },
  { value: "cheque", label: "Cheque" },
  { value: "other", label: "Other" },
] as const;

/** Which category type each kind uses (null = no category). */
export const CATEGORY_FOR_KIND: Record<TransactionKind, "income" | "expense" | "savings" | "investment" | "debt" | null> = {
  income: "income",
  expense: "expense",
  refund: "expense",
  savings_contribution: "savings",
  investment: "investment",
  debt_repayment: "debt",
  debt_drawdown: "debt",
  transfer: null,
  adjustment: null,
};

const optionalUuid = z.union([z.literal(""), z.string().uuid()]).default("");
const triState = z.enum(["", "yes", "no"]).default("");

export const transactionInputSchema = z.object({
  kind: z.enum(TRANSACTION_KINDS.map((k) => k.value) as [TransactionKind, ...TransactionKind[]]),
  occurredOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date"),
  description: z.string().trim().min(1, "Add a short description").max(280),
  amount: moneyInput.refine((v) => v.trim() !== "", "Enter an amount"),
  currency: z.string().regex(/^[A-Z]{3}$/, "Choose a currency"),
  fromWalletId: optionalUuid,
  toWalletId: optionalUuid,
  adjustmentDirection: z.enum(["increase", "decrease"]).default("increase"),
  walletAmount: moneyInput.optional().default(""),
  toAmount: moneyInput.optional().default(""),
  fxRate: z.string().trim().max(24).optional().default(""),
  interest: moneyInput.optional().default(""),
  categoryId: optionalUuid,
  paymentMethod: z.union([z.literal(""), z.enum(PAYMENT_METHODS.map((p) => p.value) as [string, ...string[]])]).default(""),
  essential: triState,
  fixed: triState,
  emergency: z.boolean().default(false),
  notes: z.string().trim().max(2000).optional().default(""),
  tags: z.array(z.string().trim().min(1).max(40)).max(10).default([]),
  refundOfId: optionalUuid,
});

export type TransactionInput = z.input<typeof transactionInputSchema>;

export type WalletInfo = { id: string; currency: string; type: string; name: string };
export type CurrencyInfo = { code: string; minor_units: number };
export type RateLookup = (from: string, to: string, date: string) => Promise<{ rate: string; date: string } | null>;

export type TransactionRow = {
  kind: TransactionKind;
  occurred_on: string;
  description: string;
  from_wallet_id: string | null;
  to_wallet_id: string | null;
  category_id: string | null;
  original_amount_minor: number;
  original_currency: string;
  from_amount_minor: number | null;
  to_amount_minor: number | null;
  base_amount_minor: number;
  base_currency: string;
  fx_rate: string;
  fx_rate_source: "same_currency" | "daily_table" | "user_override" | "derived";
  fx_rate_date: string | null;
  principal_minor: number | null;
  interest_minor: number | null;
  base_interest_minor: number | null;
  payment_method: string | null;
  is_essential: boolean | null;
  is_fixed: boolean | null;
  is_emergency: boolean;
  notes: string | null;
  refund_of_id: string | null;
  dedupe_hash: string;
};

const RATE_SCALE = 10n ** 10n;

/** Parses a positive decimal rate ("1550.25") into an integer scaled by 1e10. */
export function parseRate(input: string): bigint | null {
  const s = input.trim().replace(/,/g, "");
  if (!/^\d+(\.\d{1,10})?$/.test(s)) return null;
  const [w, f = ""] = s.split(".");
  const scaled = BigInt(w) * RATE_SCALE + BigInt((f + "0".repeat(10)).slice(0, 10));
  return scaled > 0n ? scaled : null;
}

/** Divides with rounding half away from zero. */
function divRound(n: bigint, d: bigint): bigint {
  const neg = n < 0n !== d < 0n;
  const an = n < 0n ? -n : n;
  const ad = d < 0n ? -d : d;
  const q = (an * 2n + ad) / (2n * ad);
  return neg ? -q : q;
}

/** Converts minor units between currencies using a rate quoted in major units (1 FROM = rate TO). */
export function convertMinor(amountMinor: bigint, from: CurrencyInfo, to: CurrencyInfo, rateScaled: bigint): bigint {
  const num = amountMinor * rateScaled * 10n ** BigInt(to.minor_units);
  const den = RATE_SCALE * 10n ** BigInt(from.minor_units);
  return divRound(num, den);
}

/** Rate in major units implied by two amounts, as a decimal string with up to 10 places. */
export function impliedRate(fromMinor: bigint, from: CurrencyInfo, toMinor: bigint, to: CurrencyInfo): string {
  const scaled = divRound(toMinor * RATE_SCALE * 10n ** BigInt(from.minor_units), fromMinor * 10n ** BigInt(to.minor_units));
  const whole = scaled / RATE_SCALE;
  const frac = (scaled % RATE_SCALE).toString().padStart(10, "0").replace(/0+$/, "");
  return frac ? `${whole}.${frac}` : whole.toString();
}

export function normaliseDescription(d: string) {
  return d.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

export function dedupeHash(parts: { occurredOn: string; walletId: string; kind: string; amountMinor: bigint | number; description: string }) {
  return createHash("sha256")
    .update([parts.occurredOn, parts.walletId, parts.kind, String(parts.amountMinor), normaliseDescription(parts.description)].join("|"))
    .digest("hex")
    .slice(0, 32);
}

type BuildContext = {
  wallets: WalletInfo[];
  currencies: CurrencyInfo[];
  baseCurrency: string;
  lookupRate: RateLookup;
  today: string;
};

/**
 * Turns form input into a database row. All money is integer minor units; the base amount is fixed here
 * from the actual wallet amounts where possible, otherwise from a stored or user-supplied exchange rate.
 */
export async function buildTransaction(
  raw: unknown,
  ctx: BuildContext,
): Promise<{ ok: true; row: TransactionRow; tags: string[] } | { ok: false; errors: FieldErrors }> {
  const parsed = transactionInputSchema.safeParse(raw);
  if (!parsed.success) {
    const errors: FieldErrors = {};
    for (const i of parsed.error.issues) (errors[i.path.join(".") || "_form"] ??= []).push(i.message);
    return { ok: false, errors };
  }
  const t = parsed.data;
  const errors: FieldErrors = {};
  const fail = (k: string, m: string) => ((errors[k] ??= []).push(m), null);
  const cur = new Map(ctx.currencies.map((c) => [c.code, c]));
  const wal = new Map(ctx.wallets.map((w) => [w.id, w]));
  const base = cur.get(ctx.baseCurrency);
  if (!base) return { ok: false, errors: { _form: ["Set your preferred currency in your profile first"] } };

  if (!isRealDate(t.occurredOn)) fail("occurredOn", "Choose a valid date");
  else if (t.occurredOn > addDays(ctx.today, 366)) fail("occurredOn", "Date is too far in the future");

  const spec = TRANSACTION_KINDS.find((k) => k.value === t.kind)!;
  let from: WalletInfo | undefined;
  let to: WalletInfo | undefined;
  if (spec.wallets === "from" || spec.wallets === "both" || (spec.wallets === "one" && t.adjustmentDirection === "decrease")) {
    from = wal.get(t.fromWalletId);
    if (!from) fail("fromWalletId", "Choose the account the money came from");
  }
  if (spec.wallets === "to" || spec.wallets === "both" || (spec.wallets === "one" && t.adjustmentDirection === "increase")) {
    to = wal.get(t.toWalletId);
    if (!to) fail("toWalletId", "Choose the account the money went to");
  }
  if (from && to && from.id === to.id) fail("toWalletId", "Choose two different accounts");

  const original = cur.get(t.currency);
  if (!original) fail("currency", "Choose a supported currency");

  const money = (key: string, value: string, c: CurrencyInfo | undefined, required = true): bigint | null => {
    if (!c) return null;
    if (value.trim() === "") return required ? fail(key, "Enter an amount") : null;
    try {
      const v = parseMoneyToMinor(value, c.minor_units);
      if (v === 0n && required) return fail(key, "Amount must be more than zero");
      return v;
    } catch (e) {
      return fail(key, e instanceof MoneyParseError ? e.message : "Enter a valid amount");
    }
  };

  const originalMinor = money("amount", t.amount, original);
  // The account that defines the transaction's value: where money left, or where it arrived.
  const primary = from ?? to;
  let primaryMinor: bigint | null = null;
  if (primary && original && originalMinor !== null) {
    if (primary.currency === original.code) primaryMinor = originalMinor;
    else primaryMinor = money("walletAmount", t.walletAmount, cur.get(primary.currency));
  }

  const fromMinor: bigint | null = from ? (from === primary ? primaryMinor : null) : null;
  let toMinor: bigint | null = to ? (to === primary ? primaryMinor : null) : null;

  let principal: bigint | null = null;
  let interest: bigint | null = null;
  if (t.kind === "debt_repayment" && from && fromMinor !== null) {
    interest = money("interest", t.interest, cur.get(from.currency), false);
    if (interest !== null) {
      if (interest > fromMinor) fail("interest", "Interest cannot be more than the repayment");
      principal = fromMinor - interest;
    } else {
      principal = fromMinor;
    }
  }

  // Second side of two-account kinds.
  if (from && to && fromMinor !== null) {
    const sideAmount = t.kind === "debt_repayment" ? (principal ?? fromMinor) : fromMinor;
    if (from.currency === to.currency) toMinor = sideAmount;
    else toMinor = money("toAmount", t.toAmount, cur.get(to.currency));
  }

  // Base amount.
  let baseMinor: bigint | null = null;
  let fxRate = "1";
  let fxSource: TransactionRow["fx_rate_source"] = "same_currency";
  let fxDate: string | null = null;
  if (original && originalMinor !== null && primary && primaryMinor !== null) {
    const pc = cur.get(primary.currency)!;
    const other = from && to ? (primary === from ? to : from) : undefined;
    const otherMinor = other ? (other === to ? toMinor : fromMinor) : null;
    if (primary.currency === base.code) {
      baseMinor = primaryMinor;
    } else if (original.code === base.code) {
      baseMinor = originalMinor;
    } else if (other && other.currency === base.code && otherMinor !== null && t.kind !== "debt_repayment") {
      baseMinor = otherMinor;
    } else if (t.fxRate.trim() !== "") {
      const r = parseRate(t.fxRate);
      if (!r) fail("fxRate", "Enter a valid exchange rate, e.g. 1550.25");
      else {
        baseMinor = convertMinor(primaryMinor, pc, base, r);
        fxSource = "user_override";
        fxDate = t.occurredOn;
      }
    } else {
      const found = await ctx.lookupRate(pc.code, base.code, t.occurredOn);
      if (!found) fail("fxRate", `No ${pc.code} to ${base.code} rate is available for this date. Enter the rate you used.`);
      else {
        baseMinor = convertMinor(primaryMinor, pc, base, parseRate(found.rate)!);
        fxSource = "daily_table";
        fxDate = found.date;
      }
    }
    if (baseMinor !== null) {
      // Rate stored is always "1 unit of the original currency = rate units of base currency".
      if (original.code === base.code) {
        fxRate = "1";
        fxSource = fxSource === "same_currency" ? "same_currency" : fxSource;
      } else {
        if (fxSource === "same_currency") fxSource = "derived";
        fxRate = impliedRate(originalMinor, original, baseMinor, base);
      }
    }
  }

  let baseInterest: bigint | null = null;
  if (interest !== null && fromMinor && baseMinor !== null) baseInterest = divRound(interest * baseMinor, fromMinor);

  // Category must fit the kind.
  const catType = CATEGORY_FOR_KIND[t.kind];
  if (catType && !t.categoryId) fail("categoryId", "Choose a category");

  if (Object.keys(errors).length > 0 || originalMinor === null || baseMinor === null || !original) return { ok: false, errors };

  const tri = (v: "" | "yes" | "no") => (v === "" ? null : v === "yes");
  const keyWallet = (primary ?? from ?? to)!;
  const row: TransactionRow = {
    kind: t.kind,
    occurred_on: t.occurredOn,
    description: t.description,
    from_wallet_id: from?.id ?? null,
    to_wallet_id: to?.id ?? null,
    category_id: catType ? t.categoryId : null,
    original_amount_minor: Number(originalMinor),
    original_currency: original.code,
    from_amount_minor: fromMinor !== null ? Number(fromMinor) : null,
    to_amount_minor: toMinor !== null ? Number(toMinor) : null,
    base_amount_minor: Number(baseMinor),
    base_currency: base.code,
    fx_rate: fxRate,
    fx_rate_source: fxSource,
    fx_rate_date: fxDate,
    principal_minor: t.kind === "debt_repayment" ? Number(principal) : null,
    interest_minor: t.kind === "debt_repayment" ? Number(interest ?? 0n) : null,
    base_interest_minor: t.kind === "debt_repayment" ? Number(baseInterest ?? 0n) : null,
    payment_method: t.paymentMethod || null,
    is_essential: t.kind === "expense" ? tri(t.essential) : null,
    is_fixed: t.kind === "expense" ? tri(t.fixed) : null,
    is_emergency: t.kind === "expense" ? t.emergency : false,
    notes: t.notes || null,
    refund_of_id: t.kind === "refund" && t.refundOfId ? t.refundOfId : null,
    dedupe_hash: dedupeHash({ occurredOn: t.occurredOn, walletId: keyWallet.id, kind: t.kind, amountMinor: primaryMinor!, description: t.description }),
  };
  const tags = [...new Map(t.tags.map((x) => [x.toLowerCase(), x])).values()];
  return { ok: true, row, tags };
}

export function addDays(iso: string, days: number) {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
