import { describe, expect, it } from "vitest";
import { categoryBreakdown, periodChange, periodTotals, type LedgerRow } from "./metrics";

const W = { gtb: "w-gtb", opay: "w-opay", save: "w-save", loan: "w-loan", invest: "w-inv" };
const wallets = [
  { id: W.gtb, type: "bank" }, { id: W.opay, type: "digital_wallet" }, { id: W.save, type: "savings" },
  { id: W.loan, type: "loan" }, { id: W.invest, type: "investment" },
];
const row = (r: Partial<LedgerRow> & Pick<LedgerRow, "kind" | "base_amount_minor">): LedgerRow => ({
  occurred_on: "2026-03-15", base_interest_minor: null, category_id: null, from_wallet_id: null, to_wallet_id: null, status: "posted", ...r,
});
const N = (naira: number) => Math.round(naira * 100);

// Worked example from the Phase 1 design doc (March, NGN).
const march: LedgerRow[] = [
  row({ kind: "income", base_amount_minor: N(650000), to_wallet_id: W.gtb, category_id: "salary" }),
  row({ kind: "expense", base_amount_minor: N(150000), from_wallet_id: W.gtb, category_id: "rent" }),
  row({ kind: "expense", base_amount_minor: N(45000), from_wallet_id: W.opay, category_id: "food" }),
  row({ kind: "transfer", base_amount_minor: N(100000), from_wallet_id: W.gtb, to_wallet_id: W.opay }),
  row({ kind: "savings_contribution", base_amount_minor: N(50000), from_wallet_id: W.gtb, to_wallet_id: W.save }),
  row({ kind: "debt_repayment", base_amount_minor: N(30000), base_interest_minor: N(5000), from_wallet_id: W.gtb, to_wallet_id: W.loan }),
];

describe("periodTotals: design-doc worked example", () => {
  const t = periodTotals(march, wallets, "2026-03-01", "2026-03-31");
  it("total income is ₦650,000", () => expect(t.income).toBe(N(650000)));
  it("total expenses are ₦200,000 (rent + food + ₦5,000 interest; transfer, savings and principal excluded)", () => expect(t.expenses).toBe(N(200000)));
  it("net cash flow is ₦450,000", () => expect(t.netCashFlow).toBe(N(450000)));
  it("savings rate is 7.69%", () => expect(t.savingsRate!.toFixed(4)).toBe("0.0769"));
  it("loan principal repaid is ₦25,000", () => expect(t.debtRepaid).toBe(N(25000)));
  it("the transfer is tracked but never counted as income or expense", () => expect(t.transfers).toBe(N(100000)));
});

describe("periodTotals: edge cases", () => {
  it("zero income gives no savings rate rather than infinity", () => {
    const t = periodTotals([row({ kind: "expense", base_amount_minor: 500 })], wallets, "2026-03-01", "2026-03-31");
    expect(t.savingsRate).toBeNull();
    expect(t.netCashFlow).toBe(-500);
  });
  it("empty period is all zeros", () => {
    const t = periodTotals([], wallets, "2026-03-01", "2026-03-31");
    expect(t).toMatchObject({ income: 0, expenses: 0, netCashFlow: 0, savingsRate: null });
  });
  it("refunds reduce expenses", () => {
    const t = periodTotals([
      row({ kind: "expense", base_amount_minor: N(20000) }),
      row({ kind: "refund", base_amount_minor: N(12000) }),
    ], wallets, "2026-03-01", "2026-03-31");
    expect(t.expenses).toBe(N(8000));
  });
  it("withdrawals from savings reduce the savings rate; moving between savings accounts does not", () => {
    const t = periodTotals([
      row({ kind: "income", base_amount_minor: N(100000) }),
      row({ kind: "savings_contribution", base_amount_minor: N(30000), from_wallet_id: W.gtb, to_wallet_id: W.save }),
      row({ kind: "transfer", base_amount_minor: N(10000), from_wallet_id: W.save, to_wallet_id: W.gtb }),
      row({ kind: "transfer", base_amount_minor: N(5000), from_wallet_id: W.save, to_wallet_id: W.invest }),
    ], wallets, "2026-03-01", "2026-03-31");
    expect(t.savingsRate).toBeCloseTo(0.2, 10);
    expect(t.expenses).toBe(0);
  });
  it("loan drawdowns are neither income nor expense", () => {
    const t = periodTotals([row({ kind: "debt_drawdown", base_amount_minor: N(500000), from_wallet_id: W.loan, to_wallet_id: W.gtb })], wallets, "2026-03-01", "2026-03-31");
    expect(t.income).toBe(0);
    expect(t.expenses).toBe(0);
    expect(t.debtDrawn).toBe(N(500000));
  });
  it("ignores pending, deleted, adjustments and rows outside the period", () => {
    const t = periodTotals([
      row({ kind: "expense", base_amount_minor: 100, status: "pending" }),
      row({ kind: "expense", base_amount_minor: 100, deleted_at: "2026-03-20T00:00:00Z" }),
      row({ kind: "adjustment", base_amount_minor: 100, to_wallet_id: W.gtb }),
      row({ kind: "expense", base_amount_minor: 100, occurred_on: "2026-04-01" }),
      row({ kind: "expense", base_amount_minor: 100, occurred_on: "2026-02-28" }),
    ], wallets, "2026-03-01", "2026-03-31");
    expect(t.expenses).toBe(0);
  });
  it("decimal amounts stay exact in kobo", () => {
    const rows = Array.from({ length: 1000 }, () => row({ kind: "expense", base_amount_minor: 1 })); // 1000 x ₦0.01
    expect(periodTotals(rows, wallets, "2026-03-01", "2026-03-31").expenses).toBe(1000);
  });
});

describe("categoryBreakdown and periodChange", () => {
  it("computes shares net of refunds", () => {
    const b = categoryBreakdown([
      ...march,
      row({ kind: "refund", base_amount_minor: N(5000), category_id: "food" }),
    ], "2026-03-01", "2026-03-31");
    expect(b).toEqual([
      { categoryId: "rent", amount: N(150000), share: 150000 / 190000 },
      { categoryId: "food", amount: N(40000), share: 40000 / 190000 },
    ]);
  });
  it("period change is null when the previous period is zero", () => {
    expect(periodChange(128, 100)).toBeCloseTo(0.28);
    expect(periodChange(50, 0)).toBeNull();
    expect(periodChange(0, 100)).toBe(-1);
  });
});
