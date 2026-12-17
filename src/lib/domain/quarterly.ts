/**
 * Quarterly financial health assessment. Pure and deterministic: indicators, comparisons and a written
 * report built only from the user's ledger rows, budgets, goals and the rules engine's findings.
 * Projections are labelled as estimates. All amounts are base-currency minor units.
 */
import { addMonths, endOfMonth, type SummaryRow } from "@/lib/domain/dashboard";
import { categoryBreakdown, periodChange, periodTotals, type PeriodTotals, type WalletKind } from "@/lib/domain/metrics";

export type Rating = "good" | "fair" | "attention";
export const RATING_LABEL: Record<Rating, string> = { good: "Healthy", fair: "Fair", attention: "Needs attention" };

export type Indicator = { key: string; label: string; value: string; rating: Rating; detail: string };

export type QuarterInput = {
  rows: SummaryRow[];
  wallets: WalletKind[];
  quarter: { start: string; end: string; label: string };
  previous: { start: string; end: string; label: string };
  /** The overall monthly budget currently set (budgets have no history yet), or null. */
  monthlyBudget: number | null;
  savingsTargetPct: number | null;
  goals: { name: string; status: string; onTrack: boolean | null; achieved: boolean }[];
  insights: { code: string; title: string; impact_minor: number; confidence: string }[];
  categoryName: (id: string) => string;
  parentOf: Map<string, string | null>;
  fmt: (minor: number) => string;
  /** Today; when it falls inside the quarter the report is marked as quarter-to-date. */
  today: string;
};

export type MonthRow = { month: string; label: string; income: number; expenses: number; net: number; savingsRate: number | null; discretionary: number; essential: number; debtPaid: number; withinBudget: boolean | null };

const DEFAULT_SAVINGS_TARGET = 20;
const pct = (r: number) => `${Math.round(r * 100)}%`;
const monthLabel = (m: string) => new Date(m + "T00:00:00Z").toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });

function flagSpend(rows: SummaryRow[], from: string, to: string, essential: boolean) {
  let s = 0;
  for (const r of rows) {
    if (r.occurred_on < from || r.occurred_on > to || r.is_essential !== essential) continue;
    if (r.kind === "expense") s += r.base_amount_minor;
    else if (r.kind === "refund") s -= r.base_amount_minor;
  }
  return Math.max(0, s);
}

/** Rounds down to a "nice" amount: whole thousands of the major unit when large enough. */
export function niceAmount(minor: number) {
  const step = minor >= 1_000_000 ? 100_000 : minor >= 100_000 ? 10_000 : 100;
  return Math.floor(minor / step) * step;
}

export function assessQuarter(q: QuarterInput) {
  const { rows, wallets, fmt } = q;
  const cur = periodTotals(rows, wallets, q.quarter.start, q.quarter.end);
  const prev = periodTotals(rows, wallets, q.previous.start, q.previous.end);
  const partial = q.today >= q.quarter.start && q.today <= q.quarter.end;

  const months: MonthRow[] = [0, 1, 2].map((i) => {
    const m = addMonths(q.quarter.start, i);
    const t = periodTotals(rows, wallets, m, endOfMonth(m));
    return {
      month: m, label: monthLabel(m), income: t.income, expenses: t.expenses, net: t.netCashFlow, savingsRate: t.savingsRate,
      discretionary: flagSpend(rows, m, endOfMonth(m), false), essential: flagSpend(rows, m, endOfMonth(m), true),
      debtPaid: t.debtRepaid + t.debtInterest,
      withinBudget: q.monthlyBudget === null || m > q.today ? null : t.expenses <= q.monthlyBudget,
    };
  });
  const active = months.filter((m) => m.month <= q.today);
  const n = Math.max(1, active.length);
  const disc = flagSpend(rows, q.quarter.start, q.quarter.end, false);
  const discPrev = flagSpend(rows, q.previous.start, q.previous.end, false);
  const essential = flagSpend(rows, q.quarter.start, q.quarter.end, true);
  const saved = cur.savingsContributions + cur.investments - cur.savingsWithdrawals;
  const target = q.savingsTargetPct ?? DEFAULT_SAVINGS_TARGET;

  // ---- Indicators -------------------------------------------------------------------------------
  const indicators: Indicator[] = [];
  const incomes = active.map((m) => m.income);
  const meanIncome = incomes.reduce((a, b) => a + b, 0) / n;
  if (meanIncome <= 0) indicators.push({ key: "income_stability", label: "Income stability", value: "No income", rating: "attention", detail: "No income was recorded this quarter." });
  else {
    const sd = Math.sqrt(incomes.reduce((a, b) => a + (b - meanIncome) ** 2, 0) / n);
    const cv = sd / meanIncome;
    indicators.push({
      key: "income_stability", label: "Income stability", value: `${pct(cv)} variation`, rating: cv < 0.1 ? "good" : cv < 0.25 ? "fair" : "attention",
      detail: `Monthly income averaged ${fmt(Math.round(meanIncome))} and varied by ${pct(cv)} from month to month.`,
    });
  }
  const expChange = periodChange(cur.expenses, prev.expenses);
  const incChange = periodChange(cur.income, prev.income);
  indicators.push(expChange === null
    ? { key: "expense_growth", label: "Expense growth", value: "No comparison", rating: "fair", detail: "There is no previous quarter to compare with." }
    : { key: "expense_growth", label: "Expense growth", value: `${expChange >= 0 ? "+" : "−"}${pct(Math.abs(expChange))}`, rating: expChange <= 0 ? "good" : expChange <= 0.1 ? "fair" : "attention",
        detail: `Expenses were ${fmt(cur.expenses)} against ${fmt(prev.expenses)} in ${q.previous.label}${incChange === null ? "." : `, while income changed by ${incChange >= 0 ? "+" : "−"}${pct(Math.abs(incChange))}.`}` });
  indicators.push(cur.savingsRate === null
    ? { key: "savings", label: "Savings performance", value: "—", rating: "attention", detail: "A savings rate needs income in the quarter." }
    : { key: "savings", label: "Savings performance", value: pct(cur.savingsRate), rating: cur.savingsRate * 100 >= target ? "good" : cur.savingsRate * 100 >= target / 2 ? "fair" : "attention",
        detail: `You saved or invested ${fmt(saved)}, ${pct(cur.savingsRate)} of income, against a target of ${target}%.` });
  const positive = active.filter((m) => m.net >= 0).length;
  indicators.push({ key: "cash_flow", label: "Cash flow health", value: `${positive} of ${active.length} months positive`, rating: positive === active.length ? "good" : positive >= active.length - 1 && active.length > 1 ? "fair" : "attention", detail: `Net cash flow for the quarter was ${fmt(cur.netCashFlow)}.` });
  const debtPaid = cur.debtRepaid + cur.debtInterest;
  const debtRatio = cur.income > 0 ? debtPaid / cur.income : debtPaid > 0 ? 1 : 0;
  indicators.push({ key: "debt", label: "Debt burden", value: `${pct(debtRatio)} of income`, rating: debtRatio <= 0.2 ? "good" : debtRatio <= 0.36 ? "fair" : "attention", detail: `Debt repayments, including ${fmt(cur.debtInterest)} of interest, were ${fmt(debtPaid)}.` });
  const judged = active.filter((m) => m.withinBudget !== null);
  const within = judged.filter((m) => m.withinBudget).length;
  indicators.push(q.monthlyBudget === null
    ? { key: "budget", label: "Budget discipline", value: "No budget", rating: "fair", detail: "Set a monthly budget to track this." }
    : { key: "budget", label: "Budget discipline", value: `${within} of ${judged.length} months within budget`, rating: within === judged.length ? "good" : within >= judged.length - 1 && judged.length > 1 ? "fair" : "attention", detail: `Compared with your current monthly budget of ${fmt(q.monthlyBudget)}.` });
  const discShare = cur.income > 0 ? disc / cur.income : null;
  indicators.push(discShare === null
    ? { key: "discretionary", label: "Discretionary spending", value: fmt(disc), rating: disc > 0 ? "attention" : "fair", detail: "There was no income to compare with." }
    : { key: "discretionary", label: "Discretionary spending", value: `${pct(discShare)} of income`, rating: discShare <= 0.3 ? "good" : discShare <= 0.4 ? "fair" : "attention", detail: `Non-essential spending was ${fmt(disc)} (${fmt(discPrev)} in ${q.previous.label}).` });
  const liveGoals = q.goals.filter((g) => g.status === "active" || g.status === "achieved");
  const okGoals = liveGoals.filter((g) => g.achieved || g.onTrack).length;
  indicators.push(liveGoals.length === 0
    ? { key: "goals", label: "Goal achievement", value: "No goals", rating: "fair", detail: "Add a goal to track progress." }
    : { key: "goals", label: "Goal achievement", value: `${okGoals} of ${liveGoals.length} on track or reached`, rating: okGoals / liveGoals.length >= 0.75 ? "good" : okGoals / liveGoals.length >= 0.5 ? "fair" : "attention", detail: liveGoals.map((g) => `${g.name}: ${g.achieved ? "reached" : g.onTrack ? "on track" : g.onTrack === false ? "behind" : "no date set"}`).join("; ") + "." });

  // ---- Comparisons -----------------------------------------------------------------------------
  const cmp = (label: string, a: number, b: number) => ({ label, current: fmt(a), previous: fmt(b), change: (() => { const c = periodChange(a, b); return c === null ? "—" : `${c >= 0 ? "+" : "−"}${pct(Math.abs(c))}`; })() });
  const comparisons = [
    cmp("Income", cur.income, prev.income),
    cmp("Expenses", cur.expenses, prev.expenses),
    cmp("Net cash flow", cur.netCashFlow, prev.netCashFlow),
    cmp("Saved or invested", saved, prev.savingsContributions + prev.investments - prev.savingsWithdrawals),
    cmp("Discretionary spending", disc, discPrev),
    cmp("Debt repayments", debtPaid, prev.debtRepaid + prev.debtInterest),
  ];

  const roll = (from: string, to: string) => {
    const m = new Map<string, number>();
    for (const c of categoryBreakdown(rows, from, to)) {
      const top = c.categoryId === "uncategorised" ? c.categoryId : q.parentOf.get(c.categoryId) ?? c.categoryId;
      m.set(top, (m.get(top) ?? 0) + c.amount);
    }
    return m;
  };
  const qCats = roll(q.quarter.start, q.quarter.end);
  const pCats = roll(q.previous.start, q.previous.end);
  const mCats = months.map((m) => roll(m.month, endOfMonth(m.month)));
  const categories = [...qCats.entries()]
    .filter(([, v]) => v > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([id, v]) => {
      const p = pCats.get(id) ?? 0;
      const c = periodChange(v, p);
      return { name: id === "uncategorised" ? "Uncategorised" : q.categoryName(id), months: mCats.map((m) => m.get(id) ?? 0), quarter: v, previous: p, change: c, share: cur.expenses > 0 ? v / cur.expenses : 0 };
    });

  // ---- Report ----------------------------------------------------------------------------------
  const healthy = indicators.filter((i) => i.rating === "good").length;
  const attention = indicators.filter((i) => i.rating === "attention");
  const discMonthly = disc / n;
  const cut = niceAmount(discMonthly * 0.1);
  const savedMonthly = saved / n;
  const targetMonthly = (meanIncome * target) / 100;
  const savingsGap = Math.max(0, targetMonthly - savedMonthly);
  const leakages = [...q.insights].sort((a, b) => b.impact_minor - a.impact_minor).slice(0, 5);
  const leakageTotal = leakages.reduce((a, i) => a + i.impact_minor, 0);
  const essentialMonthly = essential / n;

  const summary = [
    `${partial ? `So far in ${q.quarter.label} (quarter to date)` : `In ${q.quarter.label}`} you earned ${fmt(cur.income)} and spent ${fmt(cur.expenses)}, leaving a net cash flow of ${fmt(cur.netCashFlow)}.`,
    cur.savingsRate === null ? "No income was recorded, so a savings rate cannot be calculated." : `You saved or invested ${fmt(saved)}, a savings rate of ${pct(cur.savingsRate)} against your ${target}% target.`,
    `${healthy} of ${indicators.length} health indicators are healthy${attention.length ? `; ${attention.map((a) => a.label.toLowerCase()).join(", ")} ${attention.length === 1 ? "needs" : "need"} attention` : ""}.`,
  ];
  const observations = [
    ...categories.slice(0, 3).map((c, i) => `${c.name} was your ${["largest", "second-largest", "third-largest"][i]} spending area at ${fmt(c.quarter)} (${pct(c.share)} of expenses)${c.change === null ? "" : `, ${c.change >= 0 ? "up" : "down"} ${pct(Math.abs(c.change))} on ${q.previous.label}`}.`),
    expChange !== null && incChange !== null ? `Expenses ${expChange >= 0 ? "grew" : "fell"} ${pct(Math.abs(expChange))} while income ${incChange >= 0 ? "grew" : "fell"} ${pct(Math.abs(incChange))}.` : null,
  ].filter((x): x is string => !!x);
  const leakageLines = leakages.length
    ? [...leakages.map((l) => `${l.title} (about ${fmt(l.impact_minor)} a month).`), `Together these come to about ${fmt(leakageTotal)} a month (an estimate).`]
    : ["No financial leakages were detected this quarter."];
  const improvements = indicators.filter((i) => i.rating === "good").map((i) => `${i.label}: ${i.detail}`);
  const attentionLines = attention.map((i) => `${i.label}: ${i.detail}`);
  const adjustments = [
    ...(cut > 0 ? [`If you reduce discretionary spending by ${fmt(cut)} a month, you could keep an additional ${fmt(cut * 3)} over the next quarter (an estimate, not a guarantee).`] : []),
    ...categories.filter((c) => c.change !== null && c.change > 0.1).slice(0, 2).map((c) => `Bring ${c.name} back towards about ${fmt(niceAmount(c.previous / 3))} a month, its level in ${q.previous.label}.`),
  ];
  if (adjustments.length === 0) adjustments.push("Keep spending at this quarter's level; no category grew sharply.");
  const savingsStrategy = savingsGap > 0
    ? [`Saving an extra ${fmt(niceAmount(savingsGap))} a month would bring you to your ${target}% target (about ${fmt(Math.round(targetMonthly))} a month on average income of ${fmt(Math.round(meanIncome))}).`, "Move savings out on payday with a standing transfer, before spending."]
    : meanIncome > 0
      ? [`You met your ${target}% savings target. Keep the same automatic transfer and direct any income increase to savings first.`]
      : ["Record your income so that savings can be measured against it."];
  const debtLines = debtPaid > 0
    ? [`Debt repayments took ${pct(debtRatio)} of income (${fmt(debtPaid)}, of which ${fmt(cur.debtInterest)} was interest).`, debtRatio > 0.36 ? "This is high. Avoid new borrowing and pay down the most expensive debt first." : "This is manageable. Paying the highest-interest debt first reduces total interest."]
    : ["No debt repayments were recorded this quarter."];
  const goalsNext = [
    meanIncome > 0 ? `Savings rate of at least ${target}% (about ${fmt(Math.round(targetMonthly))} a month).` : null,
    cut > 0 ? `Discretionary spending at or below ${fmt(niceAmount(discMonthly - cut))} a month.` : null,
    essentialMonthly > 0 && !q.goals.some((g) => /emergency/i.test(g.name)) ? `Start an emergency fund towards ${fmt(niceAmount(essentialMonthly * 3))} (3 months of essential spending).` : null,
    q.monthlyBudget !== null ? `Stay within your ${fmt(q.monthlyBudget)} monthly budget in all 3 months.` : "Set a monthly budget.",
  ].filter((x): x is string => !!x);
  const plan = {
    "Days 1–30": [
      q.monthlyBudget === null ? "Set an overall monthly budget and budgets for your two largest non-essential categories." : "Set budgets for your two largest non-essential categories.",
      savingsGap > 0 ? `Set up a payday transfer of ${fmt(niceAmount(savingsGap) || niceAmount(targetMonthly))} to savings.` : "Keep your payday savings transfer.",
      q.insights.some((i) => i.code === "forgotten_subscription") ? "Review the subscriptions flagged on the Insights page and cancel any you do not use." : "Review your recurring payments and cancel any you do not use.",
    ],
    "Days 31–60": [
      cut > 0 ? `Track discretionary spending weekly and aim for ${fmt(cut)} less than this quarter's monthly average.` : "Track spending weekly on the dashboard.",
      "Act on or dismiss each open insight.",
    ],
    "Days 61–90": [
      "Compare the quarter with this report: savings rate, discretionary spending and budget months.",
      "Adjust budgets and goals for the next quarter based on what worked.",
    ],
  };

  return { partial, current: cur, previousTotals: prev, months, indicators, healthy, comparisons, categories, report: { summary, observations, leakages: leakageLines, improvements, attention: attentionLines, adjustments, savingsStrategy, debt: debtLines, goalsNext, plan } };
}

export type Assessment = ReturnType<typeof assessQuarter>;
export type { PeriodTotals };

export const REPORT_SECTIONS: [keyof Assessment["report"], string][] = [
  ["summary", "1. Executive summary"],
  ["observations", "2. Major spending observations"],
  ["leakages", "3. Financial leakages"],
  ["improvements", "4. Areas of improvement"],
  ["attention", "5. Areas requiring attention"],
  ["adjustments", "6. Recommended spending adjustments"],
  ["savingsStrategy", "7. Savings improvement strategy"],
  ["debt", "8. Debt management"],
  ["goalsNext", "9. Suggested goals for next quarter"],
  ["plan", "10. 90-day action plan"],
];
