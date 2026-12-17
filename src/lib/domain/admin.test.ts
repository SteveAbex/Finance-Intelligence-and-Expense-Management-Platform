import { describe, expect, it } from "vitest";
import { defaultPeriod, parsePeriod, platformRecommendations, type Behaviour } from "./admin";

const base: Extract<Behaviour, { suppressed: false }> = {
  suppressed: false,
  min_group: 20,
  filters: { from: "2026-10-01", to: "2026-12-31", country: null, currency: null, segment: null, wallet_type: null },
  cohort: 100,
  amounts_currency: null,
  months: [],
  categories: [],
  categories_hidden: 0,
  spenders: 100,
  budgets: [],
  budget_users: 0,
  savings: { users: 100, median_rate: 0.12, target_users: 80, share_below_target: 0.3, by_income_frequency: [] },
  recurring: { share_with_recurring: 0.5, categories: [] },
  leakages: [],
  goals: { users: 10, overall: null, by_type: [] },
};

describe("platformRecommendations", () => {
  it("returns nothing for a suppressed group", () => {
    expect(platformRecommendations({ suppressed: true, min_group: 20, filters: base.filters })).toEqual([]);
  });

  it("returns nothing when no threshold is reached", () => {
    expect(platformRecommendations(base)).toEqual([]);
  });

  it("flags categories whose budgets are often exceeded, most common first", () => {
    const recs = platformRecommendations({
      ...base,
      budgets: [
        { category: "Transportation", users: 40, users_exceeding: 14, share_exceeding: 0.35, month_exceed_rate: 0.2 },
        { category: "Food and groceries", users: 50, users_exceeding: 30, share_exceeding: 0.6, month_exceed_rate: 0.4 },
        { category: "Utilities", users: 30, users_exceeding: 6, share_exceeding: 0.2, month_exceed_rate: 0.1 },
      ],
    });
    expect(recs.map((r) => r.title)).toEqual([
      "Users frequently exceed Food and groceries budgets",
      "Users frequently exceed Transportation budgets",
    ]);
    expect(recs[0].evidence).toBe("60% of 50 users with their Food and groceries budget went over it in at least one month of the period.");
  });

  it("flags savings targets missed by at least half of users", () => {
    const recs = platformRecommendations({ ...base, savings: { ...base.savings, share_below_target: 0.62, target_users: 80 } });
    expect(recs).toHaveLength(1);
    expect(recs[0].evidence).toBe("62% of 80 users with a savings target saved less than it in the period (median savings rate 12%).");
  });

  it("compares irregular earners with users paid on a schedule (weighted by group size)", () => {
    const recs = platformRecommendations({
      ...base,
      savings: { ...base.savings, by_income_frequency: [
        { frequency: "irregular", users: 25, median_rate: 0.04 },
        { frequency: "monthly", users: 60, median_rate: 0.12 },
        { frequency: "weekly", users: 20, median_rate: 0.08 },
      ] },
    });
    // (0.12 × 60 + 0.08 × 20) / 80 = 0.11 → 11%; gap 7 points ≥ 5.
    expect(recs.map((r) => r.key)).toEqual(["savings:irregular"]);
    expect(recs[0].evidence).toBe("Median savings rate is 4% for 25 users with irregular income, against 11% for users paid on a schedule.");
  });

  it("does not flag irregular earners when the gap is under 5 points", () => {
    const recs = platformRecommendations({
      ...base,
      savings: { ...base.savings, by_income_frequency: [{ frequency: "irregular", users: 25, median_rate: 0.1 }, { frequency: "monthly", users: 60, median_rate: 0.12 }] },
    });
    expect(recs).toEqual([]);
  });

  it("flags overspending, subscriptions and goal completion from their thresholds", () => {
    const recs = platformRecommendations({
      ...base,
      months: [
        { month: "2026-10-01", earners: 90, median_savings_rate: 0.1, share_overspending: 0.3, median_expenses_minor: null },
        { month: "2026-11-01", earners: 90, median_savings_rate: 0.1, share_overspending: 0.2, median_expenses_minor: null },
        { month: "2026-12-01", earners: null, median_savings_rate: null, share_overspending: null, median_expenses_minor: null },
      ],
      leakages: [{ code: "forgotten_subscription", users: 18, share_of_users: 0.18 }, { code: "small_frequent_spend", users: 10, share_of_users: 0.1 }],
      goals: { users: 40, overall: { goals: 60, achieved: 15, completion_rate: 0.25, due_goals: 30, due_completion_rate: 0.3 }, by_type: [] },
    });
    expect(recs.map((r) => r.key).sort()).toEqual(["cashflow:overspending", "goals:completion", "leak:subscriptions"]);
    expect(recs.find((r) => r.key === "cashflow:overspending")!.evidence).toBe("On average 25% of users with income spent more than they earned in a month.");
    expect(recs.find((r) => r.key === "goals:completion")!.evidence).toBe("30% of 30 goals whose date has passed were achieved.");
  });

  it("ignores goal completion when fewer than 20 goals are due", () => {
    const recs = platformRecommendations({ ...base, goals: { users: 40, overall: { goals: 60, achieved: 1, completion_rate: 0.02, due_goals: 12, due_completion_rate: 0.08 }, by_type: [] } });
    expect(recs).toEqual([]);
  });
});

describe("reporting period", () => {
  it("defaults to the last 30 days", () => {
    expect(defaultPeriod("2026-12-17")).toEqual({ from: "2026-11-18", to: "2026-12-17" });
  });
  it("accepts a valid range and rejects bad or over-long ones", () => {
    expect(parsePeriod("2026-01-01", "2026-03-31", "2026-12-17")).toEqual({ from: "2026-01-01", to: "2026-03-31" });
    expect(parsePeriod("2026-03-31", "2026-01-01", "2026-12-17")).toEqual(defaultPeriod("2026-12-17"));
    expect(parsePeriod("2020-01-01", "2026-01-01", "2026-12-17")).toEqual(defaultPeriod("2026-12-17"));
    expect(parsePeriod("2026-01-01'; drop", "2026-03-31", "2026-12-17")).toEqual(defaultPeriod("2026-12-17"));
    expect(parsePeriod(undefined, "2026-03-31", "2026-12-17")).toEqual(defaultPeriod("2026-12-17"));
  });
});
