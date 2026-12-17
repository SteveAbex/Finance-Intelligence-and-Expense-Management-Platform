/**
 * The intelligence engine's rules. Pure, deterministic detectors over the user's own ledger. Every number
 * in an insight is computed here; the wording layer (templates or the optional AI) only phrases these facts.
 *
 * Principles (from the Phase 1 design):
 * - Context first: income, budget, savings target and 3–6 months of history decide what is unusual.
 * - A high amount alone is never called wasteful. Essential spending is never flagged as discretionary leakage;
 *   categories whose essential flag is unknown are treated as not discretionary.
 * - Transfers, savings, investments and debt drawdowns are never counted as spending.
 * All amounts are base-currency minor units.
 */
import { addMonths, endOfMonth, startOfMonth, startOfWeek, type SummaryRow } from "@/lib/domain/dashboard";
import type { BudgetStatus } from "@/lib/domain/budgets";
import { periodTotals, type WalletKind } from "@/lib/domain/metrics";
import { addDays } from "@/lib/domain/transactions";

export const INSIGHT_CODES = [
  "small_frequent_spend",
  "category_overspend",
  "unusual_transaction",
  "forgotten_subscription",
  "recurring_increase",
  "lifestyle_inflation",
  "impulse_pattern",
  "excess_discretionary",
  "budget_exceeded",
  "irregular_spend",
  "rising_obligations",
  "savings_decline",
] as const;
export type InsightCode = (typeof INSIGHT_CODES)[number];
export type Confidence = "confirmed" | "potential" | "needs_confirmation";

export const CONFIDENCE_LABEL: Record<Confidence, string> = {
  confirmed: "Confirmed",
  potential: "Potential",
  needs_confirmation: "Needs your confirmation",
};

/** One posted, non-deleted transaction with its effective flags (own flag, else its category's). */
export type EngineTxn = {
  id: string;
  occurred_on: string;
  kind: string;
  base_amount_minor: number;
  base_interest_minor: number | null;
  category_id: string | null;
  from_wallet_id: string | null;
  to_wallet_id: string | null;
  description: string;
  is_essential: boolean | null;
  is_fixed: boolean | null;
};

export type EngineCategory = { id: string; name: string; parent_id: string | null; applies_to: string };

export type FactValue = { kind: "money"; minor: number } | { kind: "pct"; value: number } | { kind: "count"; value: number } | { kind: "date"; value: string } | { kind: "text"; value: string };

export type Finding = {
  code: InsightCode;
  confidence: Confidence;
  /** What the finding is about: a category id, merchant key, transaction id, budget or "all". */
  subjectKey: string;
  /** Human label for the subject (category or merchant name). Never sent to the AI as-is. */
  subjectLabel: string;
  periodKey: string;
  /** Estimated monthly money at stake (minor units, >= 0). Ordering only. */
  impactMinor: number;
  /** Extra context for the wording (for example whether the category is essential). */
  flags: Record<string, boolean>;
  facts: Record<string, FactValue>;
};

export type EngineInput = {
  today: string;
  txns: EngineTxn[];
  categories: EngineCategory[];
  wallets: WalletKind[];
  /** This month's budget statuses with display names. */
  budgets: (BudgetStatus & { name: string })[];
  /** Merchant keys whose subscription the user confirmed, with the confirmation date. */
  confirmedSubscriptions?: Map<string, string>;
  /** User's savings target (percent of income), if set. */
  savingsTargetPct?: number | null;
};

// Thresholds. Kept together so the QA report and the Phase 1 doc can quote them.
export const RULES = {
  smallFrequent: { windowDays: 30, maxShareOfIncome: 0.02, minCount: 10, minTotalShareOfIncome: 0.05 },
  overspend: { vsMedian: 1.3, historyMonths: 3 },
  unusual: { minHistory: 8, historyDays: 180, mads: 3, minMultiple: 1.5, windowDays: 30 },
  subscription: { minMonths: 3, activeWithinDays: 45, amountTolerance: 0.05, confirmationDays: 90 },
  recurringIncrease: { minMonths: 4, increase: 0.1, stableTolerance: 0.05, activeWithinDays: 45 },
  lifestyle: { minDiscretionaryGrowth: 0.15, minGapVsIncome: 0.1 },
  impulse: { windowDays: 90, minIncomeShare: 0.25, multiple: 3, minEvents: 2 },
  excessDiscretionary: { defaultTargetPct: 30 },
  irregular: { weeks: 12, minActiveWeeks: 8, sds: 2, minMultiple: 1.5 },
  obligations: { months: 4, minRisePts: 5 },
  savingsDecline: { months: 4, minDropPts: 5 },
} as const;

// ---------------------------------------------------------------------------------------------
// Helpers

const money = (minor: number): FactValue => ({ kind: "money", minor: Math.round(minor) });
const pctFact = (ratio: number): FactValue => ({ kind: "pct", value: Math.round(ratio * 100) });
const count = (n: number): FactValue => ({ kind: "count", value: n });

export function median(xs: number[]) {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/** Median absolute deviation. */
export function mad(xs: number[]) {
  const m = median(xs);
  return median(xs.map((x) => Math.abs(x - m)));
}

/** Normalises a description into a merchant key: lower case, letters only, single spaces. */
export function merchantKey(description: string) {
  return description
    .toLowerCase()
    .replace(/[^a-z\s]/g, " ")
    .replace(/\b(ref|trf|pos|web|payment|purchase|debit|card)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const month = (d: string) => d.slice(0, 7);
const monthLabel = (m: string) => new Date(m.slice(0, 7) + "-01T00:00:00Z").toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });

class Ctx {
  readonly topOf: Map<string, string>;
  readonly catName: Map<string, string>;
  readonly thisMonth: string;
  /** Transactions sorted by date, for binary-searched date ranges. */
  readonly sorted: EngineTxn[];
  constructor(readonly input: EngineInput) {
    this.sorted = [...input.txns].sort((a, b) => (a.occurred_on < b.occurred_on ? -1 : a.occurred_on > b.occurred_on ? 1 : 0));
    const parent = new Map(input.categories.map((c) => [c.id, c.parent_id]));
    this.topOf = new Map(input.categories.map((c) => [c.id, parent.get(c.id) ?? c.id]));
    this.catName = new Map(input.categories.map((c) => [c.id, c.name]));
    this.thisMonth = startOfMonth(input.today);
  }
  top(id: string | null) {
    return id ? this.topOf.get(id) ?? id : "uncategorised";
  }
  name(id: string) {
    return this.catName.get(id) ?? "Uncategorised";
  }
  /** First day of the month `n` months before this one (n = 1 is last month). */
  monthStart(n: number) {
    return addMonths(this.thisMonth, -n);
  }
  /** Index of the first sorted transaction on or after `date`. */
  private lowerBound(date: string) {
    let lo = 0;
    let hi = this.sorted.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.sorted[mid].occurred_on < date) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }
  between(from: string, to: string) {
    return this.sorted.slice(this.lowerBound(from), this.lowerBound(addDays(to, 1)));
  }
  /** Signed spending of a transaction: expenses add, refunds subtract, anything else is not spending. */
  static spend(t: EngineTxn) {
    return t.kind === "expense" ? t.base_amount_minor : t.kind === "refund" ? -t.base_amount_minor : 0;
  }
  static discretionary(t: EngineTxn) {
    return t.is_essential === false;
  }
  income(from: string, to: string) {
    return this.between(from, to).reduce((a, t) => a + (t.kind === "income" ? t.base_amount_minor : 0), 0);
  }
  discretionarySpend(from: string, to: string) {
    return this.between(from, to).reduce((a, t) => a + (Ctx.discretionary(t) ? Ctx.spend(t) : 0), 0);
  }
  /** Monthly income: the average of the last 3 complete months, or this month so far when there is no history. */
  monthlyIncome(): number | null {
    const hist = this.income(this.monthStart(3), addDays(this.thisMonth, -1));
    if (hist > 0) return hist / 3;
    const cur = this.income(this.thisMonth, this.input.today);
    return cur > 0 ? cur : null;
  }
}

// ---------------------------------------------------------------------------------------------
// Detectors

function smallFrequentSpend(c: Ctx): Finding[] {
  const income = c.monthlyIncome();
  if (!income) return [];
  const r = RULES.smallFrequent;
  const from = addDays(c.input.today, -(r.windowDays - 1));
  const groups = new Map<string, number[]>();
  for (const t of c.between(from, c.input.today)) {
    if (t.kind !== "expense" || !Ctx.discretionary(t) || t.base_amount_minor >= income * r.maxShareOfIncome) continue;
    const k = t.category_id ?? "uncategorised"; // the most specific category, such as Eating out
    const list = groups.get(k);
    if (list) list.push(t.base_amount_minor);
    else groups.set(k, [t.base_amount_minor]);
  }
  const out: Finding[] = [];
  for (const [cat, amounts] of groups) {
    const total = amounts.reduce((a, b) => a + b, 0);
    if (amounts.length < r.minCount || total <= income * r.minTotalShareOfIncome) continue;
    out.push({
      code: "small_frequent_spend", confidence: "confirmed", subjectKey: cat, subjectLabel: c.name(cat), periodKey: month(c.input.today),
      impactMinor: Math.round(total / 2), flags: {},
      facts: {
        count: count(amounts.length), total: money(total), average: money(total / amounts.length), income_share: pctFact(total / income),
        window_days: count(r.windowDays), monthly_income: money(income), saving_if_halved: money(total / 2),
      },
    });
  }
  return out;
}

function categoryOverspend(c: Ctx): Finding[] {
  const r = RULES.overspend;
  const overBudget = new Set(c.input.budgets.filter((b) => b.state === "over" && b.categoryId).map((b) => b.categoryId));
  const sumBy = (from: string, to: string) => {
    const m = new Map<string, number>();
    for (const t of c.between(from, to)) {
      const s = Ctx.spend(t);
      if (s === 0 || (t.kind !== "expense" && t.kind !== "refund")) continue;
      const k = c.top(t.category_id);
      m.set(k, (m.get(k) ?? 0) + s);
    }
    return m;
  };
  const current = sumBy(c.thisMonth, c.input.today);
  const history = Array.from({ length: r.historyMonths }, (_, i) => sumBy(c.monthStart(i + 1), endOfMonth(c.monthStart(i + 1))));
  const essential = new Map<string, boolean | null>();
  for (const t of c.input.txns) if (t.kind === "expense") essential.set(c.top(t.category_id), t.is_essential);
  const out: Finding[] = [];
  for (const [cat, spent] of current) {
    if (overBudget.has(cat)) continue; // the budget finding already covers it
    const past = history.map((h) => h.get(cat) ?? 0);
    if (past.some((p) => p <= 0)) continue; // needs three full months of history
    const usual = median(past);
    if (spent <= usual * r.vsMedian) continue;
    out.push({
      code: "category_overspend", confidence: "confirmed", subjectKey: cat, subjectLabel: c.name(cat), periodKey: month(c.input.today),
      impactMinor: Math.round(spent - usual), flags: { essential: essential.get(cat) === true },
      facts: { spent: money(spent), usual: money(usual), over_pct: pctFact(spent / usual - 1), excess: money(spent - usual), history_months: count(r.historyMonths), period: { kind: "text", value: monthLabel(c.thisMonth) } },
    });
  }
  return out;
}

function unusualTransactions(c: Ctx): Finding[] {
  const r = RULES.unusual;
  const from = addDays(c.input.today, -(r.windowDays - 1));
  const byCat = new Map<string, EngineTxn[]>();
  for (const t of c.sorted) {
    if (t.kind !== "expense") continue;
    const k = c.top(t.category_id);
    const list = byCat.get(k);
    if (list) list.push(t);
    else byCat.set(k, [t]);
  }
  const out: Finding[] = [];
  for (const t of c.between(from, c.input.today)) {
    if (t.kind !== "expense") continue;
    const cat = c.top(t.category_id);
    const histFrom = addDays(t.occurred_on, -r.historyDays);
    const prior: number[] = [];
    for (const p of byCat.get(cat)!) {
      if (p.occurred_on >= t.occurred_on) break;
      if (p.occurred_on >= histFrom) prior.push(p.base_amount_minor);
    }
    if (prior.length < r.minHistory) continue;
    const m = median(prior);
    if (m <= 0) continue;
    const threshold = m + r.mads * Math.max(mad(prior), m * 0.1);
    if (t.base_amount_minor <= threshold || t.base_amount_minor < m * r.minMultiple) continue;
    out.push({
      code: "unusual_transaction", confidence: "potential", subjectKey: t.id, subjectLabel: t.description, periodKey: month(t.occurred_on),
      impactMinor: Math.round(t.base_amount_minor - m), flags: { essential: t.is_essential === true },
      facts: {
        amount: money(t.base_amount_minor), usual: money(m), multiple: { kind: "count", value: Math.round((t.base_amount_minor / m) * 10) / 10 },
        date: { kind: "date", value: t.occurred_on }, category: { kind: "text", value: c.name(cat) }, history_count: count(prior.length),
      },
    });
  }
  return out;
}

type Series = { key: string; label: string; category: string; occurrences: EngineTxn[] };

/** Expenses grouped by merchant, keeping merchants charged at most about once a month. */
function monthlySeries(c: Ctx): Series[] {
  const groups = new Map<string, EngineTxn[]>();
  for (const t of c.input.txns) {
    if (t.kind !== "expense") continue;
    const k = merchantKey(t.description);
    if (k.length < 2) continue;
    const g = groups.get(k);
    if (g) g.push(t);
    else groups.set(k, [t]);
  }
  const out: Series[] = [];
  for (const [key, list] of groups) {
    list.sort((a, b) => a.occurred_on.localeCompare(b.occurred_on));
    const months = new Set(list.map((t) => month(t.occurred_on)));
    if (list.length > months.size * 1.2) continue; // charged several times a month: not a subscription-like series
    const latest = list[list.length - 1];
    out.push({ key, label: latest.description, category: c.top(latest.category_id), occurrences: list });
  }
  return out;
}

/** The latest charge in each month of the run of consecutive months ending with the latest charge. */
function consecutiveRun(list: EngineTxn[]) {
  const byMonth = new Map<string, EngineTxn>();
  for (const t of list) byMonth.set(month(t.occurred_on), t);
  const run: EngineTxn[] = [];
  let m = startOfMonth(list[list.length - 1].occurred_on);
  while (byMonth.has(month(m))) {
    run.unshift(byMonth.get(month(m))!);
    m = addMonths(m, -1);
  }
  return run;
}

function forgottenSubscriptions(c: Ctx): Finding[] {
  const r = RULES.subscription;
  const isSubCat = (id: string) => /subscription/i.test(c.name(id));
  const out: Finding[] = [];
  for (const s of monthlySeries(c)) {
    if (!isSubCat(s.category)) continue;
    const run = consecutiveRun(s.occurrences);
    if (run.length < r.minMonths) continue;
    const latest = run[run.length - 1];
    if (latest.occurred_on < addDays(c.input.today, -r.activeWithinDays)) continue;
    if (run.some((t) => Math.abs(t.base_amount_minor - latest.base_amount_minor) > latest.base_amount_minor * r.amountTolerance)) continue;
    const confirmed = c.input.confirmedSubscriptions?.get(s.key);
    if (confirmed && confirmed >= addDays(c.input.today, -r.confirmationDays)) continue;
    const q = Math.floor((Number(c.input.today.slice(5, 7)) - 1) / 3) + 1;
    out.push({
      code: "forgotten_subscription", confidence: "needs_confirmation", subjectKey: s.key, subjectLabel: s.label, periodKey: `${c.input.today.slice(0, 4)}-Q${q}`,
      impactMinor: latest.base_amount_minor, flags: {},
      facts: { amount: money(latest.base_amount_minor), months: count(run.length), yearly_cost: money(latest.base_amount_minor * 12), last_charged: { kind: "date", value: latest.occurred_on } },
    });
  }
  return out;
}

function recurringIncreases(c: Ctx): Finding[] {
  const r = RULES.recurringIncrease;
  const out: Finding[] = [];
  for (const s of monthlySeries(c)) {
    const run = consecutiveRun(s.occurrences);
    if (run.length < r.minMonths) continue;
    const latest = run[run.length - 1];
    if (latest.occurred_on < addDays(c.input.today, -r.activeWithinDays)) continue;
    const prev = run.slice(-4, -1).map((t) => t.base_amount_minor);
    const avg = prev.reduce((a, b) => a + b, 0) / prev.length;
    if (prev.some((p) => Math.abs(p - avg) > avg * r.stableTolerance)) continue;
    if (latest.base_amount_minor <= avg * (1 + r.increase)) continue;
    const extra = latest.base_amount_minor - avg;
    out.push({
      code: "recurring_increase", confidence: "confirmed", subjectKey: s.key, subjectLabel: s.label, periodKey: month(latest.occurred_on),
      impactMinor: Math.round(extra), flags: { essential: latest.is_essential === true },
      facts: { previous: money(avg), current: money(latest.base_amount_minor), increase_pct: pctFact(latest.base_amount_minor / avg - 1), yearly_extra: money(extra * 12), date: { kind: "date", value: latest.occurred_on } },
    });
  }
  return out;
}

function lifestyleInflation(c: Ctx): Finding[] {
  const r = RULES.lifestyle;
  const recentFrom = c.monthStart(3);
  const priorFrom = c.monthStart(6);
  const lastDay = addDays(c.thisMonth, -1);
  const priorTo = addDays(recentFrom, -1);
  const dRecent = c.discretionarySpend(recentFrom, lastDay);
  const dPrior = c.discretionarySpend(priorFrom, priorTo);
  const iRecent = c.income(recentFrom, lastDay);
  const iPrior = c.income(priorFrom, priorTo);
  if (dPrior <= 0 || iPrior <= 0 || iRecent <= 0) return [];
  const dg = dRecent / dPrior - 1;
  const ig = iRecent / iPrior - 1;
  if (dg < r.minDiscretionaryGrowth || dg - ig < r.minGapVsIncome) return [];
  return [{
    code: "lifestyle_inflation", confidence: "potential", subjectKey: "all", subjectLabel: "Discretionary spending", periodKey: month(lastDay),
    impactMinor: Math.max(0, Math.round((dRecent - dPrior) / 3)), flags: {},
    facts: {
      recent_monthly: money(dRecent / 3), earlier_monthly: money(dPrior / 3), spending_growth: pctFact(dg), income_growth: pctFact(ig),
      extra_monthly: money((dRecent - dPrior) / 3),
    },
  }];
}

function impulsePattern(c: Ctx): Finding[] {
  const income = c.monthlyIncome();
  if (!income) return [];
  const r = RULES.impulse;
  const from = addDays(c.input.today, -(r.windowDays - 1));
  const txns = c.between(from, c.input.today);
  const paydays = [...new Set(txns.filter((t) => t.kind === "income" && t.base_amount_minor >= income * r.minIncomeShare && addDays(t.occurred_on, 1) <= c.input.today).map((t) => t.occurred_on))].sort();
  if (paydays.length < r.minEvents) return [];
  const postDays = new Set(paydays.flatMap((d) => [d, addDays(d, 1)]));
  const disc = new Map<string, number>();
  for (const t of txns) if (Ctx.discretionary(t) && t.kind === "expense") disc.set(t.occurred_on, (disc.get(t.occurred_on) ?? 0) + t.base_amount_minor);
  let otherTotal = 0;
  for (const [d, v] of disc) if (!postDays.has(d)) otherTotal += v;
  const otherDays = r.windowDays - postDays.size;
  if (otherDays <= 0) return [];
  const usualTwoDays = (otherTotal / otherDays) * 2;
  const posts = paydays.map((d) => (disc.get(d) ?? 0) + (disc.get(addDays(d, 1)) ?? 0));
  const spikes = posts.filter((p) => p > 0 && p > usualTwoDays * r.multiple);
  if (spikes.length < r.minEvents || spikes.length * 2 < paydays.length) return [];
  const avg = spikes.reduce((a, b) => a + b, 0) / spikes.length;
  return [{
    code: "impulse_pattern", confidence: "needs_confirmation", subjectKey: "all", subjectLabel: "Spending after payday", periodKey: month(c.input.today),
    impactMinor: Math.max(0, Math.round(((avg - usualTwoDays) * spikes.length) / 3)), flags: {},
    facts: { paydays: count(paydays.length), spikes: count(spikes.length), average_after_payday: money(avg), usual_two_days: money(usualTwoDays), window_days: count(r.windowDays) },
  }];
}

function excessDiscretionary(c: Ctx): Finding[] {
  const from = c.monthStart(1);
  const to = endOfMonth(from);
  const income = c.income(from, to);
  if (income <= 0) return [];
  const disc = c.discretionarySpend(from, to);
  const target = RULES.excessDiscretionary.defaultTargetPct;
  if (disc * 100 <= income * target) return [];
  return [{
    code: "excess_discretionary", confidence: "confirmed", subjectKey: "all", subjectLabel: "Discretionary spending", periodKey: month(from),
    impactMinor: Math.round(disc - (income * target) / 100), flags: {},
    facts: {
      discretionary: money(disc), income: money(income), share: pctFact(disc / income), target_pct: { kind: "pct", value: target },
      excess: money(disc - (income * target) / 100), period: { kind: "text", value: monthLabel(from) },
    },
  }];
}

function budgetExceeded(c: Ctx): Finding[] {
  return c.input.budgets
    .filter((b) => b.state !== "ok")
    .map((b) => ({
      code: "budget_exceeded" as const, confidence: "confirmed" as const, subjectKey: b.categoryId ?? "overall", subjectLabel: b.name,
      periodKey: `${month(c.thisMonth)}:${b.state}`,
      impactMinor: Math.max(0, b.projected - b.limit, b.spent - b.limit), flags: { over: b.state === "over", overall: b.categoryId === null },
      facts: {
        limit: money(b.limit), spent: money(b.spent), used_pct: pctFact(b.utilisation), days_left: count(b.daysLeft),
        ...(b.state === "over" ? { over_by: money(b.spent - b.limit) } : { remaining: money(b.remaining), daily_allowance: money(b.dailyAllowance) }),
        threshold_pct: { kind: "pct", value: b.thresholdPct },
      },
    }));
}

function irregularSpend(c: Ctx): Finding[] {
  const r = RULES.irregular;
  const lastWeek = addDays(startOfWeek(c.input.today), -7);
  const starts = Array.from({ length: r.weeks }, (_, i) => addDays(lastWeek, -7 * (r.weeks - 1 - i)));
  const totals = starts.map((s) => c.between(s, addDays(s, 6)).reduce((a, t) => a + Ctx.spend(t), 0));
  const prior = totals.slice(0, -1);
  const latest = totals[totals.length - 1];
  if (prior.filter((t) => t > 0).length < r.minActiveWeeks) return [];
  const mean = prior.reduce((a, b) => a + b, 0) / prior.length;
  const sd = Math.sqrt(prior.reduce((a, b) => a + (b - mean) ** 2, 0) / prior.length);
  if (mean <= 0 || latest <= mean + r.sds * sd || latest < mean * r.minMultiple) return [];
  return [{
    code: "irregular_spend", confidence: "potential", subjectKey: "all", subjectLabel: "Weekly spending", periodKey: lastWeek,
    impactMinor: Math.round(latest - mean), flags: {},
    facts: { week_total: money(latest), usual_week: money(mean), week_start: { kind: "date", value: lastWeek }, weeks_compared: count(prior.length) },
  }];
}

function risingObligations(c: Ctx): Finding[] {
  const r = RULES.obligations;
  const months = Array.from({ length: r.months }, (_, i) => c.monthStart(r.months - i));
  const series = months.map((m) => {
    const txns = c.between(m, endOfMonth(m));
    const income = txns.reduce((a, t) => a + (t.kind === "income" ? t.base_amount_minor : 0), 0);
    const fixed = txns.reduce((a, t) => a + (t.is_fixed === true ? Ctx.spend(t) : 0), 0);
    const debt = txns.reduce((a, t) => a + (t.kind === "debt_repayment" ? t.base_amount_minor : 0), 0);
    return { income, obligations: fixed + debt };
  });
  if (series.some((s) => s.income <= 0)) return [];
  const shares = series.map((s) => s.obligations / s.income);
  for (let i = 1; i < shares.length; i++) if (shares[i] <= shares[i - 1]) return [];
  const first = shares[0];
  const last = shares[shares.length - 1];
  if ((last - first) * 100 < r.minRisePts) return [];
  const end = series[series.length - 1];
  return [{
    code: "rising_obligations", confidence: "confirmed", subjectKey: "all", subjectLabel: "Fixed costs and debt", periodKey: month(months[months.length - 1]),
    impactMinor: Math.max(0, Math.round(end.obligations - series[0].obligations)), flags: {},
    facts: {
      share_start: pctFact(first), share_end: pctFact(last), obligations: money(end.obligations), income: money(end.income), months: count(r.months - 1),
      from_month: { kind: "text", value: monthLabel(months[0]) }, to_month: { kind: "text", value: monthLabel(months[months.length - 1]) },
    },
  }];
}

function savingsDecline(c: Ctx): Finding[] {
  const r = RULES.savingsDecline;
  const months = Array.from({ length: r.months }, (_, i) => c.monthStart(r.months - i));
  const rows = c.input.txns as unknown as SummaryRow[];
  const totals = months.map((m) => periodTotals(rows, c.input.wallets, m, endOfMonth(m)));
  const rates = totals.map((t) => t.savingsRate);
  if (rates.some((x) => x === null)) return [];
  const rs = rates as number[];
  for (let i = 1; i < rs.length; i++) if (rs[i] >= rs[i - 1]) return [];
  if ((rs[0] - rs[rs.length - 1]) * 100 < r.minDropPts) return [];
  const end = totals[totals.length - 1];
  const target = c.input.savingsTargetPct;
  return [{
    code: "savings_decline", confidence: "confirmed", subjectKey: "all", subjectLabel: "Savings rate", periodKey: month(months[months.length - 1]),
    impactMinor: Math.max(0, Math.round((rs[0] - rs[rs.length - 1]) * end.income)), flags: { hasTarget: target != null },
    facts: {
      rate_start: pctFact(rs[0]), rate_end: pctFact(rs[rs.length - 1]), months: count(r.months - 1), income: money(end.income),
      shortfall: money((rs[0] - rs[rs.length - 1]) * end.income),
      ...(target != null ? { target_pct: { kind: "pct", value: Math.round(target) } as FactValue } : {}),
      from_month: { kind: "text", value: monthLabel(months[0]) }, to_month: { kind: "text", value: monthLabel(months[months.length - 1]) },
    },
  }];
}

const CONFIDENCE_ORDER: Record<Confidence, number> = { confirmed: 0, needs_confirmation: 1, potential: 2 };

/** Runs every detector and returns findings, most certain and most valuable first. */
export function detectInsights(input: EngineInput): Finding[] {
  const c = new Ctx(input);
  const all = [
    budgetExceeded(c), categoryOverspend(c), smallFrequentSpend(c), excessDiscretionary(c), forgottenSubscriptions(c),
    recurringIncreases(c), risingObligations(c), savingsDecline(c), lifestyleInflation(c), impulsePattern(c),
    unusualTransactions(c), irregularSpend(c),
  ].flat();
  return all.sort((a, b) => CONFIDENCE_ORDER[a.confidence] - CONFIDENCE_ORDER[b.confidence] || b.impactMinor - a.impactMinor);
}

export function dedupeKey(f: Finding) {
  return `${f.code}:${f.subjectKey}:${f.periodKey}`.slice(0, 200);
}

/** Stable hash of a finding's facts, so wording is only regenerated when the numbers change. */
export function factsHash(f: Finding) {
  const text = JSON.stringify([f.confidence, f.flags, Object.entries(f.facts).sort(([a], [b]) => a.localeCompare(b))]);
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ ch, 0x5bd1e995) >>> 0;
  }
  return h1.toString(16).padStart(8, "0") + h2.toString(16).padStart(8, "0");
}
