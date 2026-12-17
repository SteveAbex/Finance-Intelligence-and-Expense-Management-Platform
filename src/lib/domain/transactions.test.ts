import { describe, expect, it } from "vitest";
import { buildTransaction, convertMinor, impliedRate, parseRate, type TransactionInput, type RateLookup } from "./transactions";

const currencies = [{ code: "NGN", minor_units: 2 }, { code: "USD", minor_units: 2 }, { code: "GBP", minor_units: 2 }, { code: "XOF", minor_units: 0 }];
const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const wallets = [
  { id: U(1), currency: "NGN", type: "bank", name: "GTBank" },
  { id: U(2), currency: "NGN", type: "cash", name: "Cash" },
  { id: U(3), currency: "USD", type: "bank", name: "Dom" },
  { id: U(4), currency: "NGN", type: "savings", name: "PiggyVest" },
  { id: U(5), currency: "NGN", type: "loan", name: "Car loan" },
  { id: U(6), currency: "GBP", type: "bank", name: "Monzo" },
];
const CAT = U(99);
const noRates: RateLookup = async () => null;
const ctx = (lookupRate: RateLookup = noRates) => ({ wallets, currencies, baseCurrency: "NGN", lookupRate, today: "2026-12-17" });
const base = (o: Partial<TransactionInput>): TransactionInput => ({
  kind: "expense", occurredOn: "2026-12-10", description: "Groceries at Shoprite", amount: "18,500", currency: "NGN", categoryId: CAT, fromWalletId: U(2), ...o,
});

describe("rate maths", () => {
  it("parses and applies rates exactly", () => {
    expect(parseRate("1550.25")).toBe(15502500000000n);
    expect(parseRate("0")).toBeNull();
    expect(parseRate("-1")).toBeNull();
    expect(convertMinor(4000n, currencies[1], currencies[0], parseRate("1540")!)).toBe(6160000n); // $40 -> ₦61,600
    expect(convertMinor(1500n, currencies[0], currencies[3], parseRate("0.37")!)).toBe(6n); // ₦15 -> 5.55 -> 6 XOF
    expect(impliedRate(4000n, currencies[1], 6160000n, currencies[0])).toBe("1540");
  });
});

describe("buildTransaction", () => {
  it("simple naira expense", async () => {
    const r = await buildTransaction(base({}), ctx());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.row).toMatchObject({ kind: "expense", from_wallet_id: U(2), to_wallet_id: null, original_amount_minor: 1850000, from_amount_minor: 1850000, base_amount_minor: 1850000, fx_rate: "1", fx_rate_source: "same_currency" });
    expect(r.row.dedupe_hash).toHaveLength(32);
  });

  it("USD card charge on a naira account uses the amount actually charged", async () => {
    const r = await buildTransaction(base({ description: "Netflix", amount: "40", currency: "USD", fromWalletId: U(1), walletAmount: "61,600" }), ctx());
    expect(r.ok && r.row).toMatchObject({ original_amount_minor: 4000, original_currency: "USD", from_amount_minor: 6160000, base_amount_minor: 6160000, fx_rate: "1540", fx_rate_source: "derived" });
  });

  it("requires the charged amount when currencies differ", async () => {
    const r = await buildTransaction(base({ amount: "40", currency: "USD", fromWalletId: U(1) }), ctx());
    expect(!r.ok && r.errors.walletAmount).toBeTruthy();
  });

  it("USD account expense needs a rate: stored daily rate, then user override", async () => {
    const r1 = await buildTransaction(base({ amount: "25.50", currency: "USD", fromWalletId: U(3) }), ctx());
    expect(!r1.ok && r1.errors.fxRate?.[0]).toMatch(/No USD to NGN rate/);
    const r2 = await buildTransaction(base({ amount: "25.50", currency: "USD", fromWalletId: U(3) }), ctx(async () => ({ rate: "1500", date: "2026-12-09" })));
    expect(r2.ok && r2.row).toMatchObject({ from_amount_minor: 2550, base_amount_minor: 3825000, fx_rate_source: "daily_table", fx_rate_date: "2026-12-09", fx_rate: "1500" });
    const r3 = await buildTransaction(base({ amount: "25.50", currency: "USD", fromWalletId: U(3), fxRate: "1,520.5" }), ctx());
    expect(r3.ok && r3.row).toMatchObject({ base_amount_minor: 3877275, fx_rate_source: "user_override" });
  });

  it("same-currency transfer moves the same amount and needs no category", async () => {
    const r = await buildTransaction(base({ kind: "transfer", description: "To Opay", amount: "100,000", fromWalletId: U(1), toWalletId: U(2), categoryId: "" }), ctx());
    expect(r.ok && r.row).toMatchObject({ from_amount_minor: 10000000, to_amount_minor: 10000000, category_id: null, base_amount_minor: 10000000 });
  });

  it("cross-currency transfer records both sides; base value comes from the naira side", async () => {
    const r = await buildTransaction(base({ kind: "transfer", description: "Sell dollars", amount: "500", currency: "USD", fromWalletId: U(3), toWalletId: U(1), toAmount: "770,000", categoryId: "" }), ctx());
    expect(r.ok && r.row).toMatchObject({ from_amount_minor: 50000, to_amount_minor: 77000000, base_amount_minor: 77000000, fx_rate: "1540", fx_rate_source: "derived" });
  });

  it("transfer to the same account is rejected", async () => {
    const r = await buildTransaction(base({ kind: "transfer", fromWalletId: U(1), toWalletId: U(1), categoryId: "" }), ctx());
    expect(!r.ok && r.errors.toWalletId?.[0]).toMatch(/different/);
  });

  it("debt repayment splits principal and interest; loan reduces by principal only", async () => {
    const r = await buildTransaction(base({ kind: "debt_repayment", description: "Car loan", amount: "30,000", fromWalletId: U(1), toWalletId: U(5), interest: "5,000" }), ctx());
    expect(r.ok && r.row).toMatchObject({ from_amount_minor: 3000000, to_amount_minor: 2500000, principal_minor: 2500000, interest_minor: 500000, base_interest_minor: 500000, base_amount_minor: 3000000 });
    const bad = await buildTransaction(base({ kind: "debt_repayment", amount: "30,000", fromWalletId: U(1), toWalletId: U(5), interest: "31,000" }), ctx());
    expect(!bad.ok && bad.errors.interest).toBeTruthy();
  });

  it("income goes to an account and requires a category", async () => {
    const r = await buildTransaction(base({ kind: "income", description: "Salary", amount: "650,000", toWalletId: U(1), fromWalletId: "", categoryId: "" }), ctx());
    expect(!r.ok && r.errors.categoryId).toBeTruthy();
    const ok = await buildTransaction(base({ kind: "income", description: "Salary", amount: "650,000", toWalletId: U(1), fromWalletId: "" }), ctx());
    expect(ok.ok && ok.row).toMatchObject({ to_wallet_id: U(1), from_wallet_id: null, to_amount_minor: 65000000, is_essential: null });
  });

  it("adjustment direction picks the wallet side", async () => {
    const r = await buildTransaction(base({ kind: "adjustment", amount: "1,000", fromWalletId: "", toWalletId: U(2), adjustmentDirection: "increase", categoryId: "" }), ctx());
    expect(r.ok && r.row).toMatchObject({ to_wallet_id: U(2), from_wallet_id: null });
    const d = await buildTransaction(base({ kind: "adjustment", amount: "1,000", fromWalletId: U(2), adjustmentDirection: "decrease", categoryId: "" }), ctx());
    expect(d.ok && d.row).toMatchObject({ from_wallet_id: U(2), to_wallet_id: null });
  });

  it("rejects zero, negative, too many decimals, bad dates and far-future dates", async () => {
    for (const [o, key] of [
      [{ amount: "0" }, "amount"], [{ amount: "-5" }, "amount"], [{ amount: "1.234" }, "amount"],
      [{ occurredOn: "2026-02-30" }, "occurredOn"], [{ occurredOn: "2029-01-01" }, "occurredOn"], [{ description: "  " }, "description"],
    ] as const) {
      const r = await buildTransaction(base(o as Partial<TransactionInput>), ctx());
      expect(r.ok, JSON.stringify(o)).toBe(false);
      expect(!r.ok && r.errors[key], JSON.stringify(o)).toBeTruthy();
    }
  });

  it("same input gives the same duplicate fingerprint regardless of punctuation and case", async () => {
    const a = await buildTransaction(base({ description: "Groceries at Shoprite!" }), ctx());
    const b = await buildTransaction(base({ description: "groceries  at shoprite" }), ctx());
    expect(a.ok && b.ok && a.row.dedupe_hash === b.row.dedupe_hash).toBe(true);
  });

  it("deduplicates tags case-insensitively", async () => {
    const r = await buildTransaction(base({ tags: ["Work", "work", "Lagos"] }), ctx());
    expect(r.ok && r.tags).toEqual(["work", "Lagos"]);
  });
});
