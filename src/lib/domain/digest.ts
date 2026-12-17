/**
 * Daily, weekly and monthly summaries. Pure: every figure comes from ledger rows (periodTotals) and the
 * rules engine's stored insights. Lines starting with "## " are section headings.
 */
import type { BudgetStatus } from "@/lib/domain/budgets";
import { addMonths, endOfMonth, type SummaryRow } from "@/lib/domain/dashboard";
import { categoryBreakdown, periodChange, periodTotals, type WalletKind } from "@/lib/domain/metrics";
import type { Message } from "@/lib/domain/notify";
import { addDays } from "@/lib/domain/transactions";

export type DigestInput = {
  rows: SummaryRow[];
  wallets: WalletKind[];
  categoryName: (id: string) => string;
  parentOf: Map<string, string | null>;
  fmt: (minor: number) => string;
  /** Overall budget for the month that matters (this month for daily/weekly, the reported month for monthly). */
  budget: BudgetStatus | null;
  insights: { title: string; action: string; impact_minor: number }[];
  goals: { name: string; progressPct: number; remaining: string }[];
  upcoming: { description: string; amount: string }[];
  unusualCount: number;
};

const pct = (r: number) => `${Math.round(r * 100)}%`;

function change(cur: number, prev: number, noun: string) {
  const c = periodChange(cur, prev);
  if (c === null) return `No earlier ${noun} to compare with.`;
  if (Math.round(c * 100) === 0) return `About the same as the previous ${noun}.`;
  return `${c > 0 ? "Up" : "Down"} ${pct(Math.abs(c))} on the previous ${noun}.`;
}

function topCategories(d: DigestInput, from: string, to: string, n = 3) {
  const totals = new Map<string, number>();
  for (const c of categoryBreakdown(d.rows, from, to)) {
    const top = c.categoryId === "uncategorised" ? c.categoryId : d.parentOf.get(c.categoryId) ?? c.categoryId;
    totals.set(top, (totals.get(top) ?? 0) + c.amount);
  }
  const all = [...totals.values()].reduce((a, b) => a + b, 0);
  return [...totals.entries()]
    .filter(([, v]) => v > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, n)
    .map(([id, v]) => `${id === "uncategorised" ? "Uncategorised" : d.categoryName(id)}: ${d.fmt(v)} (${pct(all > 0 ? v / all : 0)})`);
}

function budgetLine(d: DigestInput) {
  const b = d.budget;
  if (!b) return "No monthly budget set.";
  return b.state === "over"
    ? `Monthly budget: ${d.fmt(b.spent)} of ${d.fmt(b.limit)}, over by ${d.fmt(b.spent - b.limit)}.`
    : `Monthly budget: ${d.fmt(b.spent)} of ${d.fmt(b.limit)} used (${pct(b.utilisation)}), ${d.fmt(b.remaining)} left.`;
}

export function dailyDigest(d: DigestInput, day: string, label: string): Message & { spent: number; hasActivity: boolean } {
  const t = periodTotals(d.rows, d.wallets, day, day);
  const lines = [`Spent today: ${d.fmt(t.expenses)}.`];
  if (t.income > 0) lines.push(`Income today: ${d.fmt(t.income)}.`);
  if (d.budget) lines.push(d.budget.dailyAllowance > 0 ? `You can spend about ${d.fmt(d.budget.dailyAllowance)} a day for the rest of the month and stay within budget.` : budgetLine(d));
  if (d.unusualCount > 0) lines.push(`${d.unusualCount} unusual ${d.unusualCount === 1 ? "payment needs" : "payments need"} a quick check.`);
  if (d.upcoming.length) lines.push(`Due tomorrow: ${d.upcoming.map((u) => `${u.description} (${u.amount})`).join(", ")}.`);
  lines.push("Have you recorded everything you spent today?");
  return { title: `Daily summary for ${label}`, lines, url: "/home?period=day", amountsShown: true, spent: t.expenses, hasActivity: true };
}

export function weeklyDigest(d: DigestInput, from: string, to: string, label: string): Message & { hasActivity: boolean } {
  const t = periodTotals(d.rows, d.wallets, from, to);
  const prev = periodTotals(d.rows, d.wallets, addDays(from, -7), addDays(from, -1));
  const top = topCategories(d, from, to);
  const lines = [
    "## Income versus expenses",
    `Income ${d.fmt(t.income)}, expenses ${d.fmt(t.expenses)}, net ${d.fmt(t.netCashFlow)}.`,
    `Spending: ${change(t.expenses, prev.expenses, "week")}`,
    ...(top.length ? ["## Highest spending categories", ...top] : []),
    "## Budget",
    budgetLine(d),
  ];
  if (d.insights.length) {
    lines.push("## Patterns we noticed", ...d.insights.slice(0, 2).map((i) => i.title));
    lines.push("## For next week", ...d.insights.slice(0, 2).map((i) => i.action));
  }
  return { title: `Weekly summary, ${label}`, lines, url: `/home?period=custom&from=${from}&to=${to}`, amountsShown: true, hasActivity: t.income + t.expenses + t.savingsContributions > 0 };
}

export function monthlyDigest(d: DigestInput, month: string, label: string): Message & { hasActivity: boolean } {
  const to = endOfMonth(month);
  const t = periodTotals(d.rows, d.wallets, month, to);
  const prevFrom = addMonths(month, -1);
  const prev = periodTotals(d.rows, d.wallets, prevFrom, endOfMonth(prevFrom));
  const top = topCategories(d, month, to);
  const lines = [
    "## Performance",
    `Income ${d.fmt(t.income)}, expenses ${d.fmt(t.expenses)}, net cash flow ${d.fmt(t.netCashFlow)}.`,
    `Savings rate: ${t.savingsRate === null ? "not available (no income recorded)" : pct(t.savingsRate)}.`,
    `Spending trend: ${change(t.expenses, prev.expenses, "month")}`,
    "## Budget",
    budgetLine(d),
    ...(top.length ? ["## Where the money went", ...top] : []),
  ];
  if (d.insights.length) lines.push("## Main leakages", ...d.insights.slice(0, 3).map((i) => `${i.title} (about ${d.fmt(i.impact_minor)} a month)`));
  if (d.goals.length) lines.push("## Goals", ...d.goals.slice(0, 4).map((g) => `${g.name}: ${g.progressPct}% done, ${g.remaining} to go.`));
  if (d.insights.length) lines.push("## Recommendations", ...d.insights.slice(0, 3).map((i) => i.action));
  return { title: `Monthly report for ${label}`, lines, url: `/home?period=custom&from=${month}&to=${to}`, amountsShown: true, hasActivity: t.income + t.expenses + t.savingsContributions > 0 };
}

export function upcomingMessage(items: { description: string; amount: string }[], label: string): Message {
  return { title: `Payments due ${label}`, lines: items.map((u) => `${u.description}: ${u.amount}`), url: "/transactions", amountsShown: true };
}
