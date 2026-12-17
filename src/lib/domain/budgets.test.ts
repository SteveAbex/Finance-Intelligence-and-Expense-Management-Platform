import { describe, expect, it } from "vitest";
import { budgetAlerts, budgetStatuses, goalProgress, monthsBetween } from "./budgets";
import type { SummaryRow } from "./dashboard";

const row = (o: Partial<SummaryRow> & Pick<SummaryRow, "kind" | "occurred_on" | "base_amount_minor">): SummaryRow => ({
  base_interest_minor: 0, category_id: null, from_wallet_id: null, to_wallet_id: null, payment_method: null, is_essential: null, is_fixed: null, txn_count: 1, ...o,
});
const parentOf = new Map<string, string | null>([["food", null], ["groceries", "food"], ["eating_out", "food"], ["transport", null]]);
const rows: SummaryRow[] = [
  row({ kind: "expense", occurred_on: "2026-12-02", base_amount_minor: 4_500_000, category_id: "groceries" }),
  row({ kind: "expense", occurred_on: "2026-12-05", base_amount_minor: 2_500_000, category_id: "eating_out" }),
  row({ kind: "refund", occurred_on: "2026-12-06", base_amount_minor: 500_000, category_id: "eating_out" }),
  row({ kind: "expense", occurred_on: "2026-12-07", base_amount_minor: 3_000_000, category_id: "transport" }),
  row({ kind: "transfer", occurred_on: "2026-12-08", base_amount_minor: 9_000_000 }),
  row({ kind: "debt_repayment", occurred_on: "2026-12-09", base_amount_minor: 3_000_000, base_interest_minor: 400_000 }),
  row({ kind: "expense", occurred_on: "2026-11-30", base_amount_minor: 9_999_999, category_id: "groceries" }),
];

describe("budgetStatuses", () => {
  const budgets = [
    { id: "all", category_id: null, amount_minor: 40_000_000, alert_threshold_pct: 80 },
    { id: "b-food", category_id: "food", amount_minor: 8_000_000, alert_threshold_pct: 80 },
    { id: "b-transport", category_id: "transport", amount_minor: 2_500_000, alert_threshold_pct: 80 },
  ];
  const s = budgetStatuses(budgets, rows, parentOf, "2026-12-01", "2026-12-10");
  it("overall budget counts all spending incl. debt interest, not transfers or other months", () => {
    // 45,000 + 25,000 − 5,000 + 30,000 + 4,000 = 99,000
    expect(s[0]).toMatchObject({ spent: 9_900_000, remaining: 30_100_000, state: "ok", daysLeft: 21 });
    expect(s[0].utilisation).toBeCloseTo(0.2475, 6);
  });
  it("category budgets include subcategories and refunds", () => {
    // food: 45,000 + 25,000 − 5,000 = 65,000 of 80,000 = 81.25% → warning
    expect(s[1]).toMatchObject({ spent: 6_500_000, remaining: 1_500_000, state: "warning" });
    // 65,000 over 10 days → 6,500/day × 31 = 201,500
    expect(s[1].projected).toBe(20_150_000);
    // 15,000 left over today + 21 days = 22 days → 681.81 → floor
    expect(s[1].dailyAllowance).toBe(68_181);
  });
  it("over budget", () => {
    expect(s[2]).toMatchObject({ spent: 3_000_000, remaining: -500_000, state: "over", dailyAllowance: 0 });
  });
  it("past month: no days left, projection equals actual", () => {
    const p = budgetStatuses([budgets[1]], rows, parentOf, "2026-11-01", "2026-12-10");
    expect(p[0]).toMatchObject({ spent: 9_999_999, state: "over", daysLeft: 0, projected: 9_999_999 });
  });
  it("raises threshold and exceeded alerts once per month", () => {
    const fmt = (m: number) => `₦${(m / 100).toLocaleString("en-NG")}`;
    const a = budgetAlerts(s, (x) => (x.categoryId === "food" ? "Food" : x.categoryId === "transport" ? "Transport" : "Overall"), "2026-12-01", fmt);
    expect(a.map((x) => [x.kind, x.ref_id, x.period_key])).toEqual([
      ["budget_threshold", "food", "2026-12"],
      ["budget_exceeded", "transport", "2026-12"],
      ["budget_threshold", "transport", "2026-12"],
    ]);
    expect(a[1].body).toBe("You have spent ₦30,000 against a ₦25,000 budget this month, ₦5,000 over.");
  });
});

describe("goalProgress", () => {
  const goal = { target_minor: 120_000_000, target_date: "2027-06-30", created_at: "2026-12-01T09:00:00Z", contribution_frequency: "monthly" as const };
  it("remaining, progress and monthly recommendation", () => {
    const g = goalProgress(goal, 30_000_000, "2026-12-17");
    // ₦1,200,000 target, ₦300,000 saved → ₦900,000 left over 7 months (Dec 17 → Jun 30) = ₦128,571.43
    expect(g).toMatchObject({ remaining: 90_000_000, progress: 0.25, achieved: false, periodsLeft: 7, recommended: 12_857_143, overdue: false });
    // Expected by a straight line: 16 of 211 days → ₦90,995.26; ahead → on track.
    expect(g.expected).toBe(9_099_526);
    expect(g.onTrack).toBe(true);
  });
  it("weekly recommendation", () => {
    const g = goalProgress({ ...goal, contribution_frequency: "weekly" }, 30_000_000, "2026-12-17");
    expect(g.periodsLeft).toBe(28); // 195 days left → 28 weeks
    expect(g.recommended).toBe(Math.ceil(90_000_000 / 28));
  });
  it("achieved, overdue and no target date", () => {
    expect(goalProgress(goal, 130_000_000, "2026-12-17")).toMatchObject({ achieved: true, remaining: 0, progress: 1, recommended: 0, onTrack: true });
    expect(goalProgress(goal, 10, "2027-07-02")).toMatchObject({ overdue: true, recommended: null });
    expect(goalProgress({ ...goal, target_date: null }, 0, "2026-12-17")).toMatchObject({ recommended: null, onTrack: null, progress: 0 });
  });
  it("monthsBetween counts part months", () => {
    expect(monthsBetween("2026-12-17", "2027-06-30")).toBe(7);
    expect(monthsBetween("2026-12-17", "2027-06-17")).toBe(6);
    expect(monthsBetween("2026-12-17", "2026-12-20")).toBe(1);
  });
});
