/**
 * Budget and goal calculations. Pure functions; amounts are minor units.
 */
import { daysBetween, endOfMonth, startOfMonth, type SummaryRow } from "@/lib/domain/dashboard";

export type Budget = { id: string; category_id: string | null; amount_minor: number; alert_threshold_pct: number };

export type BudgetState = "ok" | "warning" | "over";

export type BudgetStatus = {
  id: string;
  categoryId: string | null;
  limit: number;
  spent: number;
  remaining: number;
  utilisation: number;
  state: BudgetState;
  thresholdPct: number;
  /** Straight-line forecast of month-end spending from the pace so far (an estimate). */
  projected: number;
  /** What can still be spent per day for the rest of the month (0 when over). */
  dailyAllowance: number;
  daysLeft: number;
};

/** Net spending per category id for the month (expenses − refunds; overall also adds debt interest). */
function spendByCategory(rows: SummaryRow[], from: string, to: string) {
  const byCat = new Map<string, number>();
  let total = 0;
  for (const r of rows) {
    if (r.occurred_on < from || r.occurred_on > to) continue;
    let amt = 0;
    if (r.kind === "expense") amt = r.base_amount_minor;
    else if (r.kind === "refund") amt = -r.base_amount_minor;
    else if (r.kind === "debt_repayment") {
      total += r.base_interest_minor ?? 0;
      continue;
    } else continue;
    total += amt;
    if (r.category_id) byCat.set(r.category_id, (byCat.get(r.category_id) ?? 0) + amt);
  }
  return { byCat, total };
}

/**
 * Status of each budget for the month containing `today` (or a past month when `month` is given).
 * Category budgets include their subcategories.
 */
export function budgetStatuses(budgets: Budget[], rows: SummaryRow[], parentOf: Map<string, string | null>, month: string, today: string): BudgetStatus[] {
  const from = startOfMonth(month);
  const to = endOfMonth(month);
  const { byCat, total } = spendByCategory(rows, from, to);
  const daysInMonth = daysBetween(from, to);
  const elapsed = today < from ? 0 : today > to ? daysInMonth : daysBetween(from, today);
  const daysLeft = daysInMonth - elapsed;
  return budgets.map((b) => {
    let spent: number;
    if (b.category_id === null) spent = total;
    else {
      spent = 0;
      for (const [cat, amt] of byCat) if (cat === b.category_id || parentOf.get(cat) === b.category_id) spent += amt;
    }
    spent = Math.max(0, spent);
    const utilisation = spent / b.amount_minor;
    const state: BudgetState = spent > b.amount_minor ? "over" : utilisation * 100 >= b.alert_threshold_pct ? "warning" : "ok";
    const remaining = b.amount_minor - spent;
    return {
      id: b.id,
      categoryId: b.category_id,
      limit: b.amount_minor,
      spent,
      remaining,
      utilisation,
      state,
      thresholdPct: b.alert_threshold_pct,
      projected: elapsed > 0 ? Math.round((spent / elapsed) * daysInMonth) : spent,
      dailyAllowance: daysLeft > 0 && remaining > 0 ? Math.floor(remaining / (daysLeft + (today >= from && today <= to ? 1 : 0))) : 0,
      daysLeft,
    };
  });
}

export type AlertDraft = { kind: "budget_threshold" | "budget_exceeded" | "goal_achieved"; ref_id: string; period_key: string; title: string; body: string };

/** Alerts to raise for budget states; the database ignores ones already raised this month. */
export function budgetAlerts(statuses: BudgetStatus[], nameOf: (s: BudgetStatus) => string, month: string, fmt: (minor: number) => string): AlertDraft[] {
  const key = month.slice(0, 7);
  const out: AlertDraft[] = [];
  for (const s of statuses) {
    const name = nameOf(s);
    const ref = s.categoryId ?? s.id;
    if (s.state === "over") {
      out.push({
        kind: "budget_exceeded", ref_id: ref, period_key: key,
        title: `${name} budget exceeded`,
        body: `You have spent ${fmt(s.spent)} against a ${fmt(s.limit)} budget this month, ${fmt(-s.remaining)} over.`,
      });
    }
    if (s.state === "over" || s.state === "warning") {
      out.push({
        kind: "budget_threshold", ref_id: ref, period_key: key,
        title: `${name} budget at ${Math.floor(s.utilisation * 100)}%`,
        body: `You have used ${fmt(s.spent)} of your ${fmt(s.limit)} ${name.toLowerCase()} budget. ${s.remaining > 0 ? `${fmt(s.remaining)} is left for ${s.daysLeft} more day${s.daysLeft === 1 ? "" : "s"}.` : ""}`.trim(),
      });
    }
  }
  return out;
}

export type GoalInput = {
  target_minor: number;
  target_date: string | null;
  created_at: string;
  contribution_frequency: "weekly" | "monthly" | null;
};

export type GoalProgress = {
  current: number;
  remaining: number;
  progress: number;
  achieved: boolean;
  /** Suggested amount per period to reach the target on time; null without a target date. */
  recommended: number | null;
  frequency: "weekly" | "monthly";
  periodsLeft: number | null;
  /** Where a straight line from the start to the target says you should be today. */
  expected: number | null;
  onTrack: boolean | null;
  overdue: boolean;
};

export function goalProgress(goal: GoalInput, current: number, today: string): GoalProgress {
  const target = goal.target_minor;
  const remaining = Math.max(0, target - current);
  const achieved = current >= target;
  const frequency = goal.contribution_frequency ?? "monthly";
  let recommended: number | null = null;
  let periodsLeft: number | null = null;
  let expected: number | null = null;
  let onTrack: boolean | null = null;
  let overdue = false;
  if (goal.target_date) {
    const days = daysBetween(today, goal.target_date) - 1; // days remaining after today
    overdue = days < 0 && !achieved;
    if (days >= 0) {
      periodsLeft = frequency === "weekly" ? Math.max(1, Math.ceil(days / 7)) : Math.max(1, monthsBetween(today, goal.target_date));
      recommended = achieved ? 0 : Math.ceil(remaining / periodsLeft);
    }
    const start = goal.created_at.slice(0, 10);
    const total = daysBetween(start, goal.target_date) - 1;
    if (total > 0) {
      const done = Math.min(total, Math.max(0, daysBetween(start, today) - 1));
      expected = Math.round((target * done) / total);
      onTrack = achieved || current >= expected;
    }
  }
  return { current, remaining, progress: Math.min(1, current / target), achieved, recommended, frequency, periodsLeft, expected, onTrack, overdue };
}

/** Whole calendar months from one date to another, counting a part month as one. */
export function monthsBetween(from: string, to: string): number {
  const [fy, fm, fd] = from.split("-").map(Number);
  const [ty, tm, td] = to.split("-").map(Number);
  let m = (ty - fy) * 12 + (tm - fm);
  if (td > fd) m += 1;
  return Math.max(0, m);
}
