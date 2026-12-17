import { describe, expect, it } from "vitest";
import {
  balancesAt, bucketKeys, cashFlowSeries, netPosition, periodBudget, resolvePeriod, spendingByCategory,
  spendingByFlag, spendingByPaymentMethod, topWithOther, type SummaryRow,
} from "./dashboard";
import { periodTotals } from "./metrics";

const W = [
  { id: "bank", type: "bank" },
  { id: "cash", type: "cash" },
  { id: "save", type: "savings" },
  { id: "loan", type: "loan" },
];

const row = (o: Partial<SummaryRow> & Pick<SummaryRow, "kind" | "occurred_on" | "base_amount_minor">): SummaryRow => ({
  base_interest_minor: 0, category_id: null, from_wallet_id: null, to_wallet_id: null,
  payment_method: null, is_essential: null, is_fixed: null, txn_count: 1, ...o,
});

// Controlled dataset (₦, minor units = kobo). Expected values worked out by hand below.
const ROWS: SummaryRow[] = [
  row({ kind: "income", occurred_on: "2026-11-25", base_amount_minor: 65_000_000, to_wallet_id: "bank", category_id: "salary" }),
  row({ kind: "income", occurred_on: "2026-12-01", base_amount_minor: 65_000_000, to_wallet_id: "bank", category_id: "salary" }),
  row({ kind: "expense", occurred_on: "2026-12-02", base_amount_minor: 12_000_000, from_wallet_id: "bank", category_id: "rent", payment_method: "bank_transfer", is_essential: true, is_fixed: true }),
  row({ kind: "expense", occurred_on: "2026-12-03", base_amount_minor: 4_500_000, from_wallet_id: "cash", category_id: "groceries", payment_method: "cash", is_essential: true, is_fixed: false, txn_count: 3 }),
  row({ kind: "expense", occurred_on: "2026-12-10", base_amount_minor: 2_500_000, from_wallet_id: "bank", category_id: "eating_out", payment_method: "card", is_essential: false, is_fixed: false }),
  // The database fills flags from the category (eating out: discretionary, variable).
  row({ kind: "refund", occurred_on: "2026-12-11", base_amount_minor: 500_000, to_wallet_id: "bank", category_id: "eating_out", is_essential: false, is_fixed: false }),
  row({ kind: "transfer", occurred_on: "2026-12-04", base_amount_minor: 2_000_000, from_wallet_id: "bank", to_wallet_id: "cash" }),
  row({ kind: "savings_contribution", occurred_on: "2026-12-05", base_amount_minor: 5_000_000, from_wallet_id: "bank", to_wallet_id: "save" }),
  row({ kind: "debt_repayment", occurred_on: "2026-12-15", base_amount_minor: 3_000_000, base_interest_minor: 400_000, from_wallet_id: "bank", to_wallet_id: "loan", payment_method: "direct_debit" }),
];
const parentOf = new Map<string, string | null>([["groceries", "food"], ["eating_out", "food"], ["rent", null], ["salary", null]]);

describe("resolvePeriod", () => {
  it("month, week (Monday start) and day", () => {
    expect(resolvePeriod("month", "2026-12-17")).toMatchObject({ from: "2026-12-01", to: "2026-12-31", prevFrom: "2026-11-01", prevTo: "2026-11-30", bucket: "day" });
    expect(resolvePeriod("week", "2026-12-17")).toMatchObject({ from: "2026-12-14", to: "2026-12-20", prevFrom: "2026-12-07", prevTo: "2026-12-13" });
    expect(resolvePeriod("day", "2026-12-17")).toMatchObject({ from: "2026-12-17", to: "2026-12-17", prevFrom: "2026-12-16" });
  });
  it("quarter and year follow the financial year", () => {
    expect(resolvePeriod("quarter", "2026-12-17")).toMatchObject({ from: "2026-10-01", to: "2026-12-31", prevFrom: "2026-07-01", prevTo: "2026-09-30", bucket: "week" });
    expect(resolvePeriod("year", "2026-12-17")).toMatchObject({ from: "2026-01-01", to: "2026-12-31", bucket: "month" });
    // Financial year starting in April: Dec is in Q3 (Oct–Dec), year Apr 2026 – Mar 2027.
    expect(resolvePeriod("quarter", "2026-12-17", 4)).toMatchObject({ from: "2026-10-01", to: "2026-12-31" });
    expect(resolvePeriod("year", "2026-12-17", 4)).toMatchObject({ from: "2026-04-01", to: "2027-03-31", prevFrom: "2025-04-01", prevTo: "2026-03-31" });
    expect(resolvePeriod("quarter", "2027-02-10", 4)).toMatchObject({ from: "2027-01-01", to: "2027-03-31" });
  });
  it("custom ranges, with a same-length previous period; bad input falls back to month", () => {
    expect(resolvePeriod("custom", "2026-12-17", 1, "2026-12-01", "2026-12-10")).toMatchObject({ from: "2026-12-01", to: "2026-12-10", prevFrom: "2026-11-21", prevTo: "2026-11-30" });
    expect(resolvePeriod("custom", "2026-12-17", 1, "2026-12-10", "2026-12-01")).toMatchObject({ preset: "month", from: "2026-12-01" });
    expect(resolvePeriod("nonsense", "2026-12-17")).toMatchObject({ preset: "month" });
  });
});

describe("controlled dataset: December 2026", () => {
  const t = periodTotals(ROWS, W, "2026-12-01", "2026-12-31");
  it("totals match hand calculation", () => {
    expect(t.income).toBe(65_000_000); // ₦650,000 (November salary excluded)
    // Expenses: 120,000 + 45,000 + 25,000 − 5,000 refund + 4,000 interest = ₦189,000
    expect(t.expenses).toBe(18_900_000);
    expect(t.netCashFlow).toBe(46_100_000); // ₦461,000
    expect(t.savingsRate).toBeCloseTo(50_000 / 650_000, 10); // 7.69%
    expect(t.transfers).toBe(2_000_000); // own-account transfer not counted as income or expense
    expect(t.debtRepaid).toBe(2_600_000); // principal only
  });
  it("category shares roll up subcategories", () => {
    const c = spendingByCategory(ROWS, "2026-12-01", "2026-12-31", parentOf);
    expect(c).toEqual([
      { key: "rent", amount: 12_000_000, share: 12_000_000 / 18_900_000 },
      { key: "food", amount: 6_500_000, share: 6_500_000 / 18_900_000 }, // 45,000 + 25,000 − 5,000
      { key: "__interest", amount: 400_000, share: 400_000 / 18_900_000 },
    ]);
    expect(c.reduce((a, s) => a + s.share, 0)).toBeCloseTo(1, 10);
  });
  it("payment method, fixed/variable and essential/discretionary", () => {
    const pm = Object.fromEntries(spendingByPaymentMethod(ROWS, "2026-12-01", "2026-12-31").map((s) => [s.key, s.amount]));
    // Gross of the ₦5,000 refund, which has no payment method.
    expect(pm).toEqual({ bank_transfer: 12_000_000, cash: 4_500_000, card: 2_500_000, __interest: 400_000 });
    const ess = Object.fromEntries(spendingByFlag(ROWS, "2026-12-01", "2026-12-31", "is_essential").map((s) => [s.key, s.amount]));
    expect(ess).toEqual({ yes: 16_500_000, no: 2_000_000, __interest: 400_000 });
    const fixed = Object.fromEntries(spendingByFlag(ROWS, "2026-12-01", "2026-12-31", "is_fixed").map((s) => [s.key, s.amount]));
    expect(fixed).toEqual({ yes: 12_000_000, no: 6_500_000, __interest: 400_000 });
  });
  it("cash-flow series buckets add up to the period totals", () => {
    const s = cashFlowSeries(ROWS, W, "2026-11-01", "2026-12-31", "month");
    expect(s.map((p) => p.key)).toEqual(["2026-11-01", "2026-12-01"]);
    expect(s[0]).toMatchObject({ income: 65_000_000, expenses: 0, net: 65_000_000, saved: 0 });
    expect(s[1]).toMatchObject({ income: 65_000_000, expenses: 18_900_000, net: 46_100_000, saved: 5_000_000 });
    const daily = cashFlowSeries(ROWS, W, "2026-12-01", "2026-12-31", "day");
    expect(daily).toHaveLength(31);
    expect(daily.reduce((a, p) => a + p.expenses, 0)).toBe(t.expenses);
  });
});

describe("helpers", () => {
  it("bucket keys include empty buckets", () => {
    expect(bucketKeys("2026-12-01", "2026-12-20", "week")).toEqual(["2026-11-30", "2026-12-07", "2026-12-14"]);
    expect(bucketKeys("2026-01-15", "2026-03-02", "month")).toEqual(["2026-01-01", "2026-02-01", "2026-03-01"]);
  });
  it("top slices with other", () => {
    const s = [1, 2, 3, 4].map((n) => ({ key: String(n), amount: 10 - n, share: (10 - n) / 30 }));
    expect(topWithOther(s, 2).map((x) => [x.key, x.amount])).toEqual([["1", 9], ["2", 8], ["__other", 13]]);
  });
  it("balances at past dates subtract later movements", () => {
    const at = balancesAt([{ id: "bank", type: "bank", currency: "NGN", balance: 1000 }], [
      { wallet_id: "bank", occurred_on: "2026-12-05", net_minor: 300 },
      { wallet_id: "bank", occurred_on: "2026-12-10", net_minor: -100 },
    ], ["2026-12-01", "2026-12-05", "2026-12-31"]);
    expect(at.map((x) => x.balances.get("bank"))).toEqual([800, 1100, 1000]);
  });
  it("net position converts currencies and reports wallets without a rate", () => {
    const p = netPosition([
      { id: "a", name: "Bank", type: "bank", currency: "NGN", balance: 10_000_000 },
      { id: "b", name: "Dom", type: "bank", currency: "USD", balance: 10_000 }, // $100
      { id: "c", name: "Piggy", type: "savings", currency: "NGN", balance: 5_000_000 },
      { id: "d", name: "Loan", type: "loan", currency: "NGN", balance: 20_000_000 },
      { id: "e", name: "Euro", type: "bank", currency: "EUR", balance: 100 },
    ], { code: "NGN", minor_units: 2 }, () => 2, (c) => (c === "USD" ? 1550 : null));
    expect(p).toEqual({ available: 10_000_000 + 15_500_000, savings: 5_000_000, debt: 20_000_000, netWorth: 10_500_000, unconverted: ["Euro"] });
  });
  it("period budget: exact for whole months, prorated otherwise", () => {
    expect(periodBudget(40_000_000, "2026-12-01", "2026-12-31")).toEqual({ amount: 40_000_000, prorated: false });
    expect(periodBudget(40_000_000, "2026-10-01", "2026-12-31")).toEqual({ amount: 120_000_000, prorated: false });
    expect(periodBudget(36_500_000, "2026-12-14", "2026-12-20")).toEqual({ amount: 8_400_000, prorated: true });
  });
});
