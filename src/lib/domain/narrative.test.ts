import { describe, expect, it } from "vitest";
import { INSIGHT_CODES, type Finding } from "@/lib/domain/insights";
import { displayFacts, fillSubject, NARRATIVE_FIELDS, numbersIn, numbersMatch, SUBJECT_TOKEN, templateNarrative } from "@/lib/domain/narrative";
import { formatMinor } from "@/lib/money";

const NGN = { code: "NGN", minor_units: 2, symbol: "₦" };
const fmt = (m: number) => formatMinor(m, NGN);

/** A finding with every fact any template uses, so each template can be rendered. */
function finding(code: Finding["code"], flags: Record<string, boolean> = {}): Finding {
  const m = (minor: number) => ({ kind: "money" as const, minor });
  const p = (value: number) => ({ kind: "pct" as const, value });
  const n = (value: number) => ({ kind: "count" as const, value });
  const t = (value: string) => ({ kind: "text" as const, value });
  const d = (value: string) => ({ kind: "date" as const, value });
  return {
    code, confidence: "confirmed", subjectKey: "s", subjectLabel: "Entertainment", periodKey: "2026-12", impactMinor: 1, flags,
    facts: {
      count: n(12), total: m(3_600_000), average: m(300_000), income_share: p(7), window_days: n(30), monthly_income: m(50_000_000), saving_if_halved: m(1_800_000),
      spent: m(7_000_000), usual: m(5_000_000), over_pct: p(40), excess: m(2_000_000), history_months: n(3), period: t("December 2026"),
      amount: m(4_000_000), multiple: n(3.6), date: d("2026-12-10"), category: t("Entertainment"), history_count: n(8),
      months: n(4), yearly_cost: m(5_280_000), last_charged: d("2026-12-03"), previous: m(2_000_000), current: m(2_400_000), increase_pct: p(20), yearly_extra: m(4_800_000),
      recent_monthly: m(15_000_000), earlier_monthly: m(10_000_000), spending_growth: p(50), income_growth: p(0), extra_monthly: m(5_000_000),
      paydays: n(3), spikes: n(3), average_after_payday: m(6_000_000), usual_two_days: m(200_000),
      discretionary: m(20_000_000), income: m(50_000_000), share: p(40), target_pct: p(30),
      limit: m(30_000_000), used_pct: p(110), days_left: n(14), over_by: m(3_000_000), remaining: m(5_000_000), daily_allowance: m(333_333), threshold_pct: p(80),
      week_total: m(6_000_000), usual_week: m(2_000_000), week_start: d("2026-12-07"), weeks_compared: n(11),
      share_start: p(24), share_end: p(36), obligations: m(18_000_000), from_month: t("August 2026"), to_month: t("November 2026"),
      rate_start: p(20), rate_end: p(8), shortfall: m(6_000_000),
    },
  };
}

describe("templates", () => {
  const variants: [Finding["code"], Record<string, boolean>][] = [
    ...INSIGHT_CODES.map((c) => [c, {}] as [Finding["code"], Record<string, boolean>]),
    ["budget_exceeded", { over: true }], ["category_overspend", { essential: true }], ["savings_decline", { hasTarget: true }],
  ];
  it.each(variants)("%s %o renders all seven fields from the facts", (code, flags) => {
    const f = finding(code, flags);
    const d = displayFacts(f, fmt);
    const n = templateNarrative(f, d);
    for (const k of [...NARRATIVE_FIELDS, "title"] as const) {
      expect(n[k], k).toBeTruthy();
      expect(n[k], k).not.toMatch(/undefined|NaN|null/);
    }
  });
  it("formats money, percentages and dates for Nigeria", () => {
    const d = displayFacts(finding("small_frequent_spend"), fmt);
    expect(d.total).toBe("₦36,000.00");
    expect(d.income_share).toBe("7%");
    expect(d.date).toBe("10 Dec 2026");
  });
  it("essential overspend is never called wasteful and suggests reviewing, not cutting", () => {
    const n = templateNarrative(finding("category_overspend", { essential: true }), displayFacts(finding("category_overspend"), fmt));
    expect(n.why).toMatch(/essential/);
    expect(JSON.stringify(n)).not.toMatch(/wasteful|waste/i);
    expect(n.action).not.toMatch(/pause/i);
  });
  it("no template calls any spending wasteful", () => {
    for (const c of INSIGHT_CODES) expect(JSON.stringify(templateNarrative(finding(c), displayFacts(finding(c), fmt)))).not.toMatch(/wasteful/i);
  });
});

describe("number-match guard", () => {
  const d = { count: "12", total: "₦36,000.00", window_days: "30", income_share: "7%", saving_if_halved: "₦18,000.00" };
  it("reads numbers with thousands separators and decimals", () => {
    expect(numbersIn("₦36,000.00 over 30 days, 7%")).toEqual([36000, 30, 7]);
  });
  it("accepts text that only uses the facts' numbers", () => {
    expect(numbersMatch({ observation: `${SUBJECT_TOKEN}: 12 purchases, ₦36,000.00 in 30 days (7% of income).` }, d)).toBe(true);
  });
  it("rejects an invented or rounded number", () => {
    expect(numbersMatch({ observation: "You could save ₦20,000 a month." }, d)).toBe(false);
    expect(numbersMatch({ impact: "About ₦36,500.00 this month." }, d)).toBe(false);
    expect(numbersMatch({ target: "Cut to 6 purchases." }, d)).toBe(false);
  });
  it("allows numbers from the deterministic template", () => {
    const tpl = templateNarrative(finding("lifestyle_inflation"), displayFacts(finding("lifestyle_inflation"), fmt));
    expect(numbersMatch({ timeframe: "The next 3 months" }, {}, tpl)).toBe(true);
  });
  it("fills the subject placeholder after checking", () => {
    expect(fillSubject({ title: `Do you still use ${SUBJECT_TOKEN}?` }, "Showmax 2")).toEqual({ title: "Do you still use Showmax 2?" });
  });
});
