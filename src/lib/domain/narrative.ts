/**
 * Wording for insights. Every number shown comes from the finding's facts (see insights.ts):
 * - Templates phrase the facts deterministically and are always available.
 * - Optional AI wording must pass `numbersMatch`: every number in the text must be one of the facts' numbers.
 *   Otherwise the template is used.
 */
import type { FactValue, Finding, InsightCode } from "@/lib/domain/insights";

export const NARRATIVE_FIELDS = ["observation", "why", "impact", "action", "plan", "target", "timeframe"] as const;
export type NarrativeField = (typeof NARRATIVE_FIELDS)[number];
export type Narrative = Record<NarrativeField, string> & { title: string };

export const FIELD_LABEL: Record<NarrativeField, string> = {
  observation: "What we noticed",
  why: "Why it matters",
  impact: "Financial impact",
  action: "Suggested action",
  plan: "Practical plan",
  target: "Target",
  timeframe: "Timeframe",
};

/** Placeholder the AI must use for the subject's name; the real name is never sent to the AI. */
export const SUBJECT_TOKEN = "{{subject}}";

export type Display = Record<string, string>;

export function formatDate(iso: string) {
  return new Date(iso + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

export function formatFact(v: FactValue, fmt: (minor: number) => string): string {
  switch (v.kind) {
    case "money": return fmt(v.minor);
    case "pct": return `${v.value}%`;
    case "count": return v.value.toLocaleString("en-NG");
    case "date": return formatDate(v.value);
    case "text": return v.value;
  }
}

export function displayFacts(f: Finding, fmt: (minor: number) => string): Display {
  return Object.fromEntries(Object.entries(f.facts).map(([k, v]) => [k, formatFact(v, fmt)]));
}

type T = (d: Display, s: string, f: Finding) => Narrative;

const TEMPLATES: Record<InsightCode, T> = {
  small_frequent_spend: (d, s) => ({
    title: `${s}: small purchases are adding up`,
    observation: `You made ${d.count} small purchases in ${s} in the last ${d.window_days} days, averaging ${d.average} each and totalling ${d.total}.`,
    why: `Each purchase is small, but together they used ${d.income_share} of your monthly income. Small, frequent spending is easy to miss.`,
    impact: `At this pace that is about ${d.total} a month.`,
    action: `Decide in advance how many of these purchases you want each week, and pay for them from a set weekly amount.`,
    plan: `Set a weekly ${s} allowance, check it on the dashboard each weekend, and skip one or two of the purchases you would not miss.`,
    target: `Halving these purchases would keep about ${d.saving_if_halved} a month.`,
    timeframe: `Next ${d.window_days} days`,
  }),
  category_overspend: (d, s, f) => ({
    title: `${s}: higher than usual this month`,
    observation: `You have spent ${d.spent} on ${s} so far in ${d.period}, ${d.over_pct} above your usual month (${d.usual}, the middle of the last ${d.history_months} months).`,
    why: f.flags.essential
      ? `${s} is essential spending, so this is not about cutting it. A higher month can squeeze other plans, so it is worth knowing why.`
      : `Spending well above your usual level in one category is often where a budget starts to slip.`,
    impact: `That is ${d.excess} more than a usual month so far.`,
    action: f.flags.essential
      ? `Check whether this is a one-off (for example a price rise or a yearly bill) and adjust your budget if the new level is here to stay.`
      : `Pause non-urgent ${s} spending for the rest of the month.`,
    plan: `Review this month's ${s} transactions, mark any one-offs, and set or update the budget for ${s} so you are alerted early next time.`,
    target: `Keep ${s} close to ${d.usual} a month.`,
    timeframe: `Rest of ${d.period}`,
  }),
  unusual_transaction: (d, s, f) => ({
    title: `An unusually large ${d.category} payment`,
    observation: `${s} on ${d.date} was ${d.amount}, about ${d.multiple} times your usual ${d.category} payment of ${d.usual}.`,
    why: `This is much larger than your last ${d.history_count} ${d.category} payments. It may be expected, but large surprises are worth a quick check${f.flags.essential ? "" : " for errors or duplicate charges"}.`,
    impact: `It is ${d.amount} in one payment.`,
    action: `Confirm the payment is correct. If it was planned, no action is needed.`,
    plan: `Open the transaction, check the amount against your receipt or bank statement, and dispute it with the merchant if it is wrong.`,
    target: `Every large payment recognised and correct.`,
    timeframe: `This week`,
  }),
  forgotten_subscription: (d, s) => ({
    title: `Do you still use ${s}?`,
    observation: `${s} has charged you ${d.amount} every month for ${d.months} months, most recently on ${d.last_charged}.`,
    why: `Subscriptions renew automatically, so ones you no longer use keep costing money quietly.`,
    impact: `It costs ${d.yearly_cost} a year.`,
    action: `If you still use it, confirm it below and we will not ask again for 90 days. If not, cancel it before the next charge.`,
    plan: `Check when you last used ${s}. Cancel through the provider's app or website, or move to a cheaper plan if one fits.`,
    target: `Keep only the subscriptions you use.`,
    timeframe: `Before the next charge`,
  }),
  recurring_increase: (d, s) => ({
    title: `${s} now costs more`,
    observation: `Your regular payment to ${s} went from about ${d.previous} to ${d.current} on ${d.date}, an increase of ${d.increase_pct}.`,
    why: `Price rises on regular bills are easy to miss because they renew automatically.`,
    impact: `That adds about ${d.yearly_extra} a year.`,
    action: `Check whether the new price is expected, and compare it with other providers or plans.`,
    plan: `Look for a notice of the price change, ask the provider about a cheaper plan, and update any budget that includes this bill.`,
    target: `Return to about ${d.previous} a month, or accept the new price on purpose.`,
    timeframe: `Before the next payment`,
  }),
  lifestyle_inflation: (d) => ({
    title: `Discretionary spending is growing faster than income`,
    observation: `Your discretionary spending averaged ${d.recent_monthly} a month over the last 3 months, up ${d.spending_growth} on the 3 months before (${d.earlier_monthly}). Income changed by ${d.income_growth}.`,
    why: `When non-essential spending grows faster than income, less is left for savings and goals, even if each purchase feels affordable.`,
    impact: `About ${d.extra_monthly} more a month than before.`,
    action: `Choose which new regular spending is worth keeping and put a monthly limit on the rest.`,
    plan: `Compare this quarter's discretionary categories with the one before, set budgets for the two that grew most, and move part of any pay rise straight into savings.`,
    target: `Bring discretionary spending back towards ${d.earlier_monthly} a month.`,
    timeframe: `Next 3 months`,
  }),
  impulse_pattern: (d) => ({
    title: `Spending jumps right after payday`,
    observation: `After ${d.spikes} of your ${d.paydays} paydays in the last ${d.window_days} days, you spent on average ${d.average_after_payday} on non-essentials within 2 days, compared with ${d.usual_two_days} in a usual 2 days.`,
    why: `Spending a lot right after income arrives can leave less for the rest of the month and for savings.`,
    impact: `About ${d.average_after_payday} goes out in the 2 days after each of these paydays.`,
    action: `Move your savings and bill money out on payday, before spending.`,
    plan: `Set a standing transfer to savings on payday, and wait a day before any non-essential purchase in the 2 days after.`,
    target: `Keep post-payday non-essential spending close to ${d.usual_two_days}.`,
    timeframe: `Next payday`,
  }),
  excess_discretionary: (d) => ({
    title: `Discretionary spending was above ${d.target_pct} of income`,
    observation: `In ${d.period} you spent ${d.discretionary} on non-essentials, ${d.share} of your income of ${d.income}.`,
    why: `A common guide is to keep wants to about ${d.target_pct} of income so that needs and savings are covered.`,
    impact: `That is ${d.excess} above the ${d.target_pct} guide.`,
    action: `Set budgets for your largest non-essential categories.`,
    plan: `Pick the two non-essential categories you spent most on, give each a monthly budget, and review them weekly on the Budgets page.`,
    target: `Non-essentials at or below ${d.target_pct} of income.`,
    timeframe: `Next month`,
  }),
  budget_exceeded: (d, s, f) => f.flags.over ? {
    title: `${s} budget exceeded`,
    observation: `You have spent ${d.spent} against your ${s} budget of ${d.limit} (${d.used_pct}), with ${d.days_left} days left in the month.`,
    why: `Going over a budget means money is coming from somewhere else in your plan.`,
    impact: `You are ${d.over_by} over.`,
    action: `Pause non-essential spending in this budget for the rest of the month.`,
    plan: `Review the transactions in this budget, move any that belong elsewhere, and decide whether the limit needs to change next month.`,
    target: `No further spending in this budget this month.`,
    timeframe: `Rest of this month`,
  } : {
    title: `${s} budget is ${d.used_pct} used`,
    observation: `You have spent ${d.spent} of your ${s} budget of ${d.limit} (${d.used_pct}), with ${d.days_left} days left in the month.`,
    why: `You have passed your ${d.threshold_pct} alert level, so the rest of the month needs some care.`,
    impact: `${d.remaining} is left in this budget.`,
    action: `Keep spending in this budget to about ${d.daily_allowance} a day.`,
    plan: `Check this budget every few days and delay purchases that can wait until next month.`,
    target: `Finish the month within ${d.limit}.`,
    timeframe: `Rest of this month`,
  },
  irregular_spend: (d) => ({
    title: `Last week's spending was unusually high`,
    observation: `In the week starting ${d.week_start} you spent ${d.week_total}, compared with ${d.usual_week} in a usual week over the previous ${d.weeks_compared} weeks.`,
    why: `A week far above your normal pattern may be a planned one-off, or a sign that spending is drifting.`,
    impact: `It is ${d.week_total} in one week.`,
    action: `Check whether last week included one-off costs. If not, look at what changed.`,
    plan: `Review last week's transactions and mark any one-offs so they are easier to recognise later.`,
    target: `Weekly spending close to ${d.usual_week}.`,
    timeframe: `This week`,
  }),
  rising_obligations: (d) => ({
    title: `Fixed costs and debt are taking more of your income`,
    observation: `Fixed costs and debt repayments rose from ${d.share_start} of income in ${d.from_month} to ${d.share_end} in ${d.to_month}, rising every month.`,
    why: `When obligations take a growing share of income, there is less room to save or handle surprises.`,
    impact: `In ${d.to_month} they were ${d.obligations} of your ${d.income} income.`,
    action: `List your fixed bills and debts, and look for one to reduce, refinance or pay off.`,
    plan: `Check each fixed bill for a cheaper plan, avoid new debt for now, and put any extra money towards the most expensive debt first.`,
    target: `Bring obligations back towards ${d.share_start} of income.`,
    timeframe: `Next 3 months`,
  }),
  savings_decline: (d, _s, f) => ({
    title: `Your savings rate has fallen for ${d.months} months`,
    observation: `Your savings rate went from ${d.rate_start} in ${d.from_month} to ${d.rate_end} in ${d.to_month}, falling every month.`,
    why: f.flags.hasTarget ? `Your target is ${d.target_pct} of income, and a steady fall makes it harder to reach your goals.` : `A steady fall in savings makes it harder to build a safety net and reach your goals.`,
    impact: `At your ${d.rate_start} rate you would have saved about ${d.shortfall} more of your ${d.income} income in ${d.to_month}.`,
    action: `Make saving automatic and happen first, on payday.`,
    plan: `Set a standing transfer to savings on payday, then use the dashboard to see which spending grew as savings fell.`,
    target: f.flags.hasTarget ? `Back to ${d.target_pct} of income.` : `Back to ${d.rate_start} of income.`,
    timeframe: `Next 3 months`,
  }),
};

export function templateNarrative(f: Finding, display: Display): Narrative {
  return TEMPLATES[f.code](display, f.subjectLabel, f);
}

const NUMBER = /\d+(?:,\d{3})*(?:\.\d+)?/g;

export function numbersIn(text: string): number[] {
  return (text.match(NUMBER) ?? []).map((n) => Number(n.replace(/,/g, "")));
}

/**
 * True when every number in the text is one of the facts' numbers (or a number in the deterministic template,
 * such as "3 months"). Numbers in the subject's name are not checked because the AI never sees the name.
 */
export function numbersMatch(narrative: Record<string, string>, display: Display, template?: Record<string, string>): boolean {
  const allowed = new Set([...Object.values(display), ...Object.values(template ?? {})].flatMap(numbersIn));
  return Object.values(narrative).every((text) => numbersIn(text.replaceAll(SUBJECT_TOKEN, "")).every((n) => allowed.has(n)));
}

export function fillSubject(narrative: Record<string, string>, subject: string): Record<string, string> {
  return Object.fromEntries(Object.entries(narrative).map(([k, v]) => [k, v.replaceAll(SUBJECT_TOKEN, subject)]));
}
