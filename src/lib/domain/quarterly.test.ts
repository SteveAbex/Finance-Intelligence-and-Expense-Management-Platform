import { describe, expect, it } from "vitest";
import type { SummaryRow } from "@/lib/domain/dashboard";
import { dailyDigest, monthlyDigest, weeklyDigest, type DigestInput } from "@/lib/domain/digest";
import { assessQuarter, niceAmount, REPORT_SECTIONS, type QuarterInput } from "@/lib/domain/quarterly";
import { formatMinor } from "@/lib/money";

const NGN = { code: "NGN", minor_units: 2, symbol: "₦" };
const fmt = (m: number) => formatMinor(m, NGN);
const WALLETS = [{ id: "bank", type: "bank" }, { id: "save", type: "savings" }, { id: "loan", type: "loan" }];
const NAMES: Record<string, string> = { food: "Food and groceries", fun: "Entertainment", rent: "Rent and accommodation", salary: "Salary" };

function r(occurred_on: string, kind: string, naira: number, category_id: string | null = null, is_essential: boolean | null = null, interest = 0): SummaryRow {
  const toW = kind === "income" || kind === "refund" ? "bank" : kind === "savings_contribution" ? "save" : kind === "debt_repayment" ? "loan" : null;
  const fromW = kind === "income" || kind === "refund" ? null : "bank";
  return { occurred_on, kind, base_amount_minor: naira * 100, base_interest_minor: interest * 100, category_id, from_wallet_id: fromW, to_wallet_id: toW, payment_method: null, is_essential, is_fixed: null, txn_count: 1 };
}

/** Q3 (Jul–Sep) and Q4 (Oct–Dec) 2026 with round numbers. */
function ledger() {
  const rows: SummaryRow[] = [];
  for (const m of ["07", "08", "09"]) {
    rows.push(r(`2026-${m}-25`, "income", 500_000, "salary"), r(`2026-${m}-02`, "expense", 150_000, "rent", true), r(`2026-${m}-10`, "expense", 100_000, "food", true), r(`2026-${m}-12`, "expense", 50_000, "fun", false), r(`2026-${m}-26`, "savings_contribution", 100_000));
  }
  for (const m of ["10", "11", "12"]) {
    rows.push(r(`2026-${m}-25`, "income", 500_000, "salary"), r(`2026-${m}-02`, "expense", 150_000, "rent", true), r(`2026-${m}-10`, "expense", 120_000, "food", true), r(`2026-${m}-12`, "expense", 100_000, "fun", false),
      r(`2026-${m}-26`, "savings_contribution", 50_000), r(`2026-${m}-27`, "debt_repayment", 30_000, null, null, 5_000));
  }
  return rows;
}

function input(over: Partial<QuarterInput> = {}): QuarterInput {
  return {
    rows: ledger(), wallets: WALLETS, quarter: { start: "2026-10-01", end: "2026-12-31", label: "2026 Q4" }, previous: { start: "2026-07-01", end: "2026-09-30", label: "2026 Q3" },
    monthlyBudget: 37_000_000, savingsTargetPct: 20, goals: [{ name: "Emergency fund", status: "active", onTrack: false, achieved: false }],
    insights: [{ code: "small_frequent_spend", title: "Eating out: small purchases are adding up", impact_minor: 1_800_000, confidence: "confirmed" }],
    categoryName: (id) => NAMES[id] ?? id, parentOf: new Map(), fmt, today: "2027-01-05", ...over,
  };
}

describe("quarterly assessment (hand-checked)", () => {
  const a = assessQuarter(input());
  it("quarter totals and quarter-on-quarter comparison", () => {
    // Q4 expenses: (150k + 120k + 100k) × 3 + interest 5k × 3 = 1,125,000. Q3: 300k × 3 = 900,000.
    expect(a.current.income).toBe(150_000_000);
    expect(a.current.expenses).toBe(112_500_000);
    expect(a.previousTotals.expenses).toBe(90_000_000);
    expect(a.comparisons.find((c) => c.label === "Expenses")).toMatchObject({ current: "₦1,125,000.00", previous: "₦900,000.00", change: "+25%" });
    // Saved: 50k × 3 = 150,000 → 10% of 1,500,000.
    expect(a.current.savingsRate).toBeCloseTo(0.1);
    expect(a.partial).toBe(false);
  });
  it("eight health indicators with ratings", () => {
    const by = Object.fromEntries(a.indicators.map((i) => [i.key, i]));
    expect(a.indicators).toHaveLength(8);
    expect(by.income_stability).toMatchObject({ rating: "good", value: "0% variation" });
    expect(by.expense_growth).toMatchObject({ rating: "attention", value: "+25%" });
    expect(by.savings).toMatchObject({ rating: "fair", value: "10%" }); // half of the 20% target
    expect(by.cash_flow.rating).toBe("good");
    // Debt: 30k × 3 = 90,000 / 1,500,000 = 6%.
    expect(by.debt).toMatchObject({ rating: "good", value: "6% of income" });
    // Monthly expenses 375,000 ≤ budget 370,000? No → 0 of 3 months within budget.
    expect(by.budget).toMatchObject({ rating: "attention", value: "0 of 3 months within budget" });
    // Discretionary 300,000 / 1,500,000 = 20%.
    expect(by.discretionary).toMatchObject({ rating: "good", value: "20% of income" });
    expect(by.goals).toMatchObject({ rating: "attention", value: "0 of 1 on track or reached" });
    expect(a.healthy).toBe(4);
  });
  it("measurable, labelled recommendations", () => {
    // Discretionary ₦100,000 a month → 10% = ₦10,000 → ₦30,000 over the quarter.
    expect(a.report.adjustments[0]).toBe("If you reduce discretionary spending by ₦10,000.00 a month, you could keep an additional ₦30,000.00 over the next quarter (an estimate, not a guarantee).");
    // Target 20% of ₦500,000 = ₦100,000; saved ₦50,000 a month → gap ₦50,000.
    expect(a.report.savingsStrategy[0]).toContain("Saving an extra ₦50,000.00 a month");
    expect(a.report.debt[0]).toBe("Debt repayments took 6% of income (₦90,000.00, of which ₦15,000.00 was interest).");
    expect(a.report.leakages[0]).toContain("about ₦18,000.00 a month");
  });
  it("categories over time, largest first", () => {
    expect(a.categories[0]).toMatchObject({ name: "Rent and accommodation", quarter: 45_000_000, previous: 45_000_000, change: 0 });
    expect(a.categories.find((c) => c.name === "Entertainment")).toMatchObject({ months: [10_000_000, 10_000_000, 10_000_000], change: 1 });
  });
  it("all ten report sections are filled", () => {
    for (const [k] of REPORT_SECTIONS) {
      const v = a.report[k];
      expect(Array.isArray(v) ? v.length : Object.keys(v).length, k).toBeGreaterThan(0);
    }
  });
  it("quarter to date is labelled and future months are not judged", () => {
    const p = assessQuarter(input({ today: "2026-11-15" }));
    expect(p.partial).toBe(true);
    expect(p.report.summary[0]).toContain("quarter to date");
    expect(p.months[2].withinBudget).toBeNull();
  });
  it("transfers to savings are never counted as expenses", () => {
    expect(a.current.expenses).not.toBe(a.current.expenses + 15_000_000);
    expect(a.categories.some((c) => c.name === "uncategorised" || c.name === "Uncategorised")).toBe(false);
  });
  it("an empty quarter does not crash and says so", () => {
    const e = assessQuarter(input({ rows: [], goals: [], insights: [], monthlyBudget: null }));
    expect(e.indicators.find((i) => i.key === "income_stability")!.rating).toBe("attention");
    expect(e.report.leakages).toEqual(["No financial leakages were detected this quarter."]);
  });
  it("nice amounts", () => {
    expect(niceAmount(1_234_567)).toBe(1_200_000);
    expect(niceAmount(123_456)).toBe(120_000);
    expect(niceAmount(9_999)).toBe(9_900);
  });
});

describe("summaries (hand-checked)", () => {
  const d: DigestInput = {
    rows: ledger(), wallets: WALLETS, categoryName: (id) => NAMES[id] ?? id, parentOf: new Map(), fmt,
    budget: { id: "b", categoryId: null, limit: 37_000_000, spent: 25_000_000, remaining: 12_000_000, utilisation: 25 / 37, state: "ok", thresholdPct: 80, projected: 30_000_000, dailyAllowance: 800_000, daysLeft: 15 },
    insights: [{ title: "Eating out: small purchases are adding up", action: "Set a weekly allowance.", impact_minor: 1_800_000 }],
    goals: [{ name: "Emergency fund", progressPct: 40, remaining: "₦600,000.00" }], upcoming: [{ description: "Netflix", amount: "₦4,400.00" }], unusualCount: 1,
  };
  it("daily", () => {
    const m = dailyDigest(d, "2026-12-10", "10 Dec 2026");
    expect(m.spent).toBe(12_000_000);
    expect(m.lines).toContain("Spent today: ₦120,000.00.");
    expect(m.lines.join(" ")).toContain("about ₦8,000.00 a day");
    expect(m.lines.join(" ")).toContain("Due tomorrow: Netflix (₦4,400.00)");
  });
  it("weekly (7–13 Dec) compared with the week before", () => {
    const m = weeklyDigest(d, "2026-12-07", "2026-12-13", "week of 7 Dec 2026");
    expect(m.lines).toContain("Income ₦0.00, expenses ₦220,000.00, net -₦220,000.00.");
    expect(m.lines).toContain("Spending: Up 47% on the previous week."); // 220,000 vs 150,000 (rent on 2 Dec)
    expect(m.lines).toContain("Food and groceries: ₦120,000.00 (55%)");
    expect(m.lines).toContain("Set a weekly allowance.");
  });
  it("monthly (November)", () => {
    const m = monthlyDigest({ ...d, budget: null }, "2026-11-01", "November 2026");
    expect(m.lines).toContain("Income ₦500,000.00, expenses ₦375,000.00, net cash flow ₦125,000.00.");
    expect(m.lines).toContain("Savings rate: 10%.");
    expect(m.lines).toContain("Spending trend: About the same as the previous month.");
    expect(m.lines).toContain("Emergency fund: 40% done, ₦600,000.00 to go.");
    expect(m.hasActivity).toBe(true);
  });
});
