/**
 * Administrator analytics: shapes returned by the database and the platform recommendation rules.
 * Everything here works on aggregates of at least MIN_GROUP users; no individual data reaches this module.
 */

export const MIN_GROUP = 20;

export type Overview = {
  total_users: number;
  onboarded_users: number;
  new_users: number;
  dau: number;
  wau: number;
  mau: number;
  active_in_period: number;
  daily: { day: string; active: number; new_users: number }[];
  retention: { cohort: string; size: number; month1: number | null; month2: number | null; month3: number | null }[];
  engagement: { avg_active_days_30d: number | null; transactions_created: number; users_adding_transactions: number };
  notifications: { channel: "email" | "push"; status: "sent" | "failed" | "skipped"; count: number }[];
  notifications_by_type: { type: string; sent: number; failed: number; skipped: number }[];
  errors: { total: number; by_source: Record<string, number>; recent: { at: string; source: string; route: string | null; name: string | null; digest: string | null }[] };
  features: {
    areas: Record<string, number>;
    budgets: number;
    goals: number;
    recurring: number;
    imports: number;
    receipts: number;
    push_devices: number;
    ai_insights_consent: number;
    analytics_consent: number;
  };
  support: { may_benefit: number; active_grants: number };
  subscriptions: null;
};

export type BehaviourFilters = { from: string; to: string; country: string | null; currency: string | null; segment: string | null; wallet_type: string | null };

export type Behaviour =
  | { suppressed: true; min_group: number; filters: BehaviourFilters }
  | {
      suppressed: false;
      min_group: number;
      filters: BehaviourFilters;
      cohort: number;
      amounts_currency: string | null;
      months: { month: string; earners: number | null; median_savings_rate: number | null; share_overspending: number | null; median_expenses_minor: number | null }[];
      categories: { category: string; users: number; share_of_users: number; avg_share_of_spend: number }[];
      categories_hidden: number;
      spenders: number;
      budgets: { category: string; users: number; users_exceeding: number; share_exceeding: number; month_exceed_rate: number }[];
      budget_users: number;
      savings: {
        users: number;
        median_rate: number | null;
        target_users: number;
        share_below_target: number | null;
        by_income_frequency: { frequency: string; users: number; median_rate: number }[];
      };
      recurring: { share_with_recurring: number; categories: { category: string; users: number; share_of_users: number }[] };
      leakages: { code: string; users: number; share_of_users: number }[];
      goals: {
        users: number;
        overall: { goals: number; achieved: number; completion_rate: number; due_goals: number; due_completion_rate: number | null } | null;
        by_type: { type: string; users: number; goals: number; completion_rate: number }[];
      };
    };

export const LEAKAGE_LABEL: Record<string, string> = {
  small_frequent_spend: "Frequent small purchases",
  category_overspend: "Category overspending",
  unusual_transaction: "Unusually large payments",
  forgotten_subscription: "Possibly forgotten subscriptions",
  recurring_increase: "Recurring bills that went up",
  lifestyle_inflation: "Lifestyle inflation",
  impulse_pattern: "Spending soon after payday",
  excess_discretionary: "High discretionary spending",
  budget_exceeded: "Budgets exceeded",
  irregular_spend: "Irregular spending weeks",
  rising_obligations: "Rising fixed obligations",
  savings_decline: "Falling savings rate",
};

export type PlatformRecommendation = {
  key: string;
  title: string;
  evidence: string;
  initiative: string;
  measure: string;
  /** Share of the group affected, for ordering. */
  weight: number;
};

const pc = (x: number) => `${Math.round(x * 100)}%`;

/**
 * Platform-wide education and support ideas, from aggregated behaviour only. Each one names the
 * evidence it rests on, a suggested initiative and how to measure it. Never targets individuals.
 */
export function platformRecommendations(b: Behaviour): PlatformRecommendation[] {
  if (b.suppressed) return [];
  const out: PlatformRecommendation[] = [];

  for (const bud of b.budgets) {
    if (bud.share_exceeding < 0.3) continue;
    const name = bud.category === "Overall budget" ? "their overall monthly budget" : `their ${bud.category} budget`;
    out.push({
      key: `budget:${bud.category}`,
      title: bud.category === "Overall budget" ? "Many users go over their monthly budget" : `Users frequently exceed ${bud.category} budgets`,
      evidence: `${pc(bud.share_exceeding)} of ${bud.users} users with ${name} went over it in at least one month of the period.`,
      initiative: bud.category === "Overall budget"
        ? "Publish a short guide on setting a realistic monthly budget from the last three months of spending, and remind users to review it at the start of each month."
        : `Offer practical ${bud.category.toLowerCase()} planning content (weekly limits, price comparison) and suggest a budget based on the user's own three-month average.`,
      measure: `Share of users exceeding ${name}; aim for a 10-point fall over the next quarter.`,
      weight: bud.share_exceeding,
    });
  }

  const s = b.savings;
  if (s.share_below_target !== null && s.share_below_target >= 0.5) {
    out.push({
      key: "savings:target",
      title: "Most users are not reaching their savings targets",
      evidence: `${pc(s.share_below_target)} of ${s.target_users} users with a savings target saved less than it in the period${s.median_rate !== null ? ` (median savings rate ${pc(s.median_rate)})` : ""}.`,
      initiative: "Promote \"save first\" automation: a recurring transfer to savings on payday, starting at a small, achievable amount.",
      measure: "Share of users meeting their savings target; median savings rate.",
      weight: s.share_below_target,
    });
  }

  const irregular = s.by_income_frequency.find((f) => f.frequency === "irregular");
  const regular = s.by_income_frequency.filter((f) => f.frequency !== "irregular");
  if (irregular && regular.length > 0) {
    const regularMedian = regular.reduce((a, f) => a + f.median_rate * f.users, 0) / regular.reduce((a, f) => a + f.users, 0);
    if (regularMedian - irregular.median_rate >= 0.05) {
      out.push({
        key: "savings:irregular",
        title: "Users with irregular income need a different budgeting approach",
        evidence: `Median savings rate is ${pc(irregular.median_rate)} for ${irregular.users} users with irregular income, against ${pc(regularMedian)} for users paid on a schedule.`,
        initiative: "Offer a buffer-based budget for irregular earners: budget from the lowest recent month and move anything above it to a buffer account.",
        measure: "Median savings rate of users with irregular income.",
        weight: regularMedian - irregular.median_rate,
      });
    }
  }

  const overspending = b.months.map((m) => m.share_overspending).filter((x): x is number => x !== null);
  if (overspending.length > 0) {
    const avg = overspending.reduce((a, x) => a + x, 0) / overspending.length;
    if (avg >= 0.25) {
      out.push({
        key: "cashflow:overspending",
        title: "Many users spend more than they earn",
        evidence: `On average ${pc(avg)} of users with income spent more than they earned in a month.`,
        initiative: "Run a cash-flow basics series: tracking every expense for 30 days, separating needs from wants, and a mid-month check-in notification.",
        measure: "Share of users whose monthly expenses exceed income.",
        weight: avg,
      });
    }
  }

  const leak = (code: string) => b.leakages.find((l) => l.code === code);
  const subs = leak("forgotten_subscription");
  if (subs && subs.share_of_users >= 0.15) {
    out.push({
      key: "leak:subscriptions",
      title: "Recurring subscriptions are a common source of unnecessary spending",
      evidence: `${pc(subs.share_of_users)} of users had a subscription flagged as possibly forgotten.`,
      initiative: "Run a quarterly \"subscription check\" campaign that walks users through their recurring payments.",
      measure: "Share of users with a forgotten-subscription finding; subscriptions cancelled after the campaign.",
      weight: subs.share_of_users,
    });
  }
  const small = leak("small_frequent_spend");
  if (small && small.share_of_users >= 0.2) {
    out.push({
      key: "leak:small",
      title: "Small, frequent purchases add up for many users",
      evidence: `${pc(small.share_of_users)} of users had frequent small purchases flagged.`,
      initiative: "Share content on weekly spending allowances for small purchases and show the monthly total of small purchases on the dashboard.",
      measure: "Share of users with a small-purchases finding.",
      weight: small.share_of_users,
    });
  }
  const disc = leak("excess_discretionary");
  if (disc && disc.share_of_users >= 0.2) {
    out.push({
      key: "leak:discretionary",
      title: "Discretionary spending is high for many users",
      evidence: `${pc(disc.share_of_users)} of users spent over 30% of income on non-essentials in a month.`,
      initiative: "Promote the 50/30/20 budget method with examples in local prices.",
      measure: "Share of users with a high-discretionary finding.",
      weight: disc.share_of_users,
    });
  }

  const g = b.goals.overall;
  if (g && g.due_completion_rate !== null && g.due_goals >= MIN_GROUP && g.due_completion_rate < 0.4) {
    out.push({
      key: "goals:completion",
      title: "Few goals are reached by their target date",
      evidence: `${pc(g.due_completion_rate)} of ${g.due_goals} goals whose date has passed were achieved.`,
      initiative: "Encourage smaller, time-bound goals with an automatic weekly contribution, and send a progress nudge when a goal falls behind.",
      measure: "Goal completion rate by target date.",
      weight: 1 - g.due_completion_rate,
    });
  }

  return out.sort((a, z) => z.weight - a.weight);
}

/** Default reporting period: the last 30 days up to today. */
export function defaultPeriod(today: string): { from: string; to: string } {
  const d = new Date(today + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() - 29);
  return { from: d.toISOString().slice(0, 10), to: today };
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;
/** Validates a period from the query string; falls back to the default. At most two years. */
export function parsePeriod(from: unknown, to: unknown, today: string): { from: string; to: string } {
  const def = defaultPeriod(today);
  if (typeof from !== "string" || typeof to !== "string" || !ISO.test(from) || !ISO.test(to)) return def;
  const f = Date.parse(from + "T00:00:00Z");
  const t = Date.parse(to + "T00:00:00Z");
  if (Number.isNaN(f) || Number.isNaN(t) || t < f || (t - f) / 86_400_000 > 731) return def;
  return { from, to };
}
