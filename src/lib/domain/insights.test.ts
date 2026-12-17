import { describe, expect, it } from "vitest";
import type { BudgetStatus } from "@/lib/domain/budgets";
import { dedupeKey, detectInsights, factsHash, mad, median, merchantKey, type EngineCategory, type EngineInput, type EngineTxn, type Finding } from "@/lib/domain/insights";

const TODAY = "2026-12-17";
const CATS: EngineCategory[] = [
  { id: "salary", name: "Salary", parent_id: null, applies_to: "income" },
  { id: "food", name: "Food and groceries", parent_id: null, applies_to: "expense" },
  { id: "eatout", name: "Eating out", parent_id: "food", applies_to: "expense" },
  { id: "fun", name: "Entertainment", parent_id: null, applies_to: "expense" },
  { id: "subs", name: "Subscriptions", parent_id: null, applies_to: "expense" },
  { id: "rent", name: "Rent and accommodation", parent_id: null, applies_to: "expense" },
  { id: "util", name: "Utilities", parent_id: null, applies_to: "expense" },
  { id: "misc", name: "Religious contributions", parent_id: null, applies_to: "expense" },
];
const FLAGS: Record<string, [boolean | null, boolean | null]> = {
  food: [true, false], eatout: [false, false], fun: [false, false], subs: [false, true], rent: [true, true], util: [true, false], misc: [null, false], salary: [null, null],
};
const WALLETS = [{ id: "bank", type: "bank" }, { id: "save", type: "savings" }, { id: "loan", type: "loan" }];

let seq = 0;
function tx(occurred_on: string, kind: string, naira: number, category_id: string | null, description = "x"): EngineTxn {
  const [ess, fixed] = category_id ? FLAGS[category_id] : [null, null];
  const out = kind === "income" || kind === "refund";
  return {
    id: `t${++seq}`, occurred_on, kind, base_amount_minor: Math.round(naira * 100), base_interest_minor: null, category_id, description,
    from_wallet_id: out ? null : "bank", to_wallet_id: out ? "bank" : kind === "savings_contribution" ? "save" : kind === "debt_repayment" ? "loan" : null,
    is_essential: ess, is_fixed: fixed,
  };
}
const salary = (d: string, naira = 500_000) => tx(d, "income", naira, "salary", "Salary");

function run(txns: EngineTxn[], extra: Partial<EngineInput> = {}) {
  return detectInsights({ today: TODAY, txns, categories: CATS, wallets: WALLETS, budgets: [], ...extra });
}
const only = (fs: Finding[], code: Finding["code"]) => fs.filter((f) => f.code === code);
const money = (f: Finding, k: string) => (f.facts[k] as { minor: number }).minor;
const val = (f: Finding, k: string) => (f.facts[k] as { value: number | string }).value;
/** Three months of ₦500,000 salary (Sep, Oct, Nov) so monthly income is ₦500,000. */
const BASE = () => [salary("2026-09-25"), salary("2026-10-25"), salary("2026-11-25")];

describe("statistics helpers", () => {
  it("median and MAD", () => {
    expect(median([5, 1, 3])).toBe(3);
    expect(median([1, 2, 3, 4])).toBe(2.5);
    expect(median([])).toBe(0);
    expect(mad([1, 1, 2, 2, 4, 6, 9])).toBe(1);
  });
  it("merchant keys ignore numbers, punctuation and bank noise words", () => {
    expect(merchantKey("NETFLIX.COM 12/2026")).toBe("netflix com");
    expect(merchantKey("POS Purchase - Netflix.com")).toBe("netflix com");
    expect(merchantKey("123")).toBe("");
  });
});

describe("small frequent spending", () => {
  it("flags 12 small eating-out purchases totalling 7.2% of income", () => {
    // Income ₦500,000: small means under ₦10,000 (2%); the total must exceed ₦25,000 (5%).
    const txns = [...BASE(), ...Array.from({ length: 12 }, (_, i) => tx(`2026-12-${String(i + 1).padStart(2, "0")}`, "expense", 3_000, "eatout"))];
    const [f] = only(run(txns), "small_frequent_spend");
    expect(f.subjectKey).toBe("eatout"); // the most specific category
    expect(f.confidence).toBe("confirmed");
    expect(val(f, "count")).toBe(12);
    expect(money(f, "total")).toBe(3_600_000);
    expect(money(f, "average")).toBe(300_000);
    expect(val(f, "income_share")).toBe(7);
    expect(money(f, "saving_if_halved")).toBe(1_800_000);
  });
  it("ignores essential groceries however frequent", () => {
    const txns = [...BASE(), ...Array.from({ length: 15 }, (_, i) => tx(`2026-12-${String(i + 1).padStart(2, "0")}`, "expense", 3_000, "food"))];
    expect(only(run(txns), "small_frequent_spend")).toHaveLength(0);
  });
  it("needs at least 10 purchases and more than 5% of income", () => {
    const nine = [...BASE(), ...Array.from({ length: 9 }, (_, i) => tx(`2026-12-0${i + 1}`, "expense", 9_000, "fun"))];
    expect(only(run(nine), "small_frequent_spend")).toHaveLength(0);
    const cheap = [...BASE(), ...Array.from({ length: 12 }, (_, i) => tx(`2026-12-${String(i + 1).padStart(2, "0")}`, "expense", 2_000, "fun"))]; // ₦24,000 = 4.8%
    expect(only(run(cheap), "small_frequent_spend")).toHaveLength(0);
  });
  it("does nothing without income to compare with", () => {
    const txns = Array.from({ length: 12 }, (_, i) => tx(`2026-12-${String(i + 1).padStart(2, "0")}`, "expense", 3_000, "fun"));
    expect(only(run(txns), "small_frequent_spend")).toHaveLength(0);
  });
});

describe("category overspend", () => {
  const history = () => [
    tx("2026-09-10", "expense", 40_000, "fun"), tx("2026-10-10", "expense", 50_000, "fun"), tx("2026-11-10", "expense", 60_000, "fun"),
  ];
  it("flags spending above 130% of the 3-month median", () => {
    const [f] = only(run([...history(), tx("2026-12-05", "expense", 70_000, "fun")]), "category_overspend");
    expect(money(f, "usual")).toBe(5_000_000);
    expect(money(f, "spent")).toBe(7_000_000);
    expect(val(f, "over_pct")).toBe(40);
    expect(money(f, "excess")).toBe(2_000_000);
    expect(f.flags.essential).toBe(false);
  });
  it("refunds reduce the month's spending", () => {
    expect(only(run([...history(), tx("2026-12-05", "expense", 70_000, "fun"), tx("2026-12-06", "refund", 10_000, "fun")]), "category_overspend")).toHaveLength(0);
  });
  it("needs three months of history", () => {
    expect(only(run([history()[1], history()[2], tx("2026-12-05", "expense", 200_000, "fun")]), "category_overspend")).toHaveLength(0);
  });
  it("leaves categories that are over budget to the budget finding", () => {
    const budgets = [{ id: "b", categoryId: "fun", name: "Entertainment", limit: 5_000_000, spent: 7_000_000, remaining: -2_000_000, utilisation: 1.4, state: "over", thresholdPct: 80, projected: 9_000_000, dailyAllowance: 0, daysLeft: 14 } as BudgetStatus & { name: string }];
    const fs = run([...history(), tx("2026-12-05", "expense", 70_000, "fun")], { budgets });
    expect(only(fs, "category_overspend")).toHaveLength(0);
    expect(only(fs, "budget_exceeded")).toHaveLength(1);
  });
  it("marks essential categories so the wording does not call them wasteful", () => {
    const fs = run([tx("2026-09-01", "expense", 10_000, "util"), tx("2026-10-01", "expense", 10_000, "util"), tx("2026-11-01", "expense", 10_000, "util"), tx("2026-12-01", "expense", 20_000, "util")]);
    expect(only(fs, "category_overspend")[0].flags.essential).toBe(true);
  });
});

describe("unusual transactions", () => {
  const usual = () => Array.from({ length: 8 }, (_, i) => tx(`2026-${String(7 + Math.floor(i / 2)).padStart(2, "0")}-1${i % 2}`, "expense", 10_000 + (i % 3) * 1_000, "fun"));
  it("flags a payment far above median + 3 MAD with 8 earlier payments", () => {
    // Earlier: 10k,11k,12k,10k,11k,12k,10k,11k → median 11,000, MAD 1,000 → threshold max(1,000, 1,100)*3 + 11,000 = 14,300.
    const [f] = only(run([...usual(), tx("2026-12-10", "expense", 40_000, "fun", "Concert tickets")]), "unusual_transaction");
    expect(f.confidence).toBe("potential");
    expect(money(f, "usual")).toBe(1_100_000);
    expect(val(f, "multiple")).toBe(3.6);
    expect(f.subjectLabel).toBe("Concert tickets");
  });
  it("needs 8 earlier payments in the category", () => {
    expect(only(run([...usual().slice(1), tx("2026-12-10", "expense", 40_000, "fun")]), "unusual_transaction")).toHaveLength(0);
  });
  it("does not flag a payment within the normal spread", () => {
    expect(only(run([...usual(), tx("2026-12-10", "expense", 14_000, "fun")]), "unusual_transaction")).toHaveLength(0);
  });
});

describe("subscriptions", () => {
  const months = ["2026-09-03", "2026-10-03", "2026-11-03", "2026-12-03"];
  it("asks about a subscription charged the same amount for 4 consecutive months", () => {
    const [f] = only(run(months.map((d) => tx(d, "expense", 4_400, "subs", `Showmax ${d}`))), "forgotten_subscription");
    expect(f.confidence).toBe("needs_confirmation");
    expect(f.subjectKey).toBe("showmax");
    expect(val(f, "months")).toBe(4);
    expect(money(f, "yearly_cost")).toBe(5_280_000);
    expect(f.periodKey).toBe("2026-Q4");
  });
  it("respects a confirmation within 90 days", () => {
    const txns = months.map((d) => tx(d, "expense", 4_400, "subs", "Showmax"));
    expect(only(run(txns, { confirmedSubscriptions: new Map([["showmax", "2026-11-01"]]) }), "forgotten_subscription")).toHaveLength(0);
    expect(only(run(txns, { confirmedSubscriptions: new Map([["showmax", "2026-08-01"]]) }), "forgotten_subscription")).toHaveLength(1);
  });
  it("ignores lapsed, irregular or non-subscription series", () => {
    expect(only(run(["2026-07-03", "2026-08-03", "2026-09-03"].map((d) => tx(d, "expense", 4_400, "subs", "Old"))), "forgotten_subscription")).toHaveLength(0);
    expect(only(run(["2026-08-03", "2026-10-03", "2026-12-03"].map((d) => tx(d, "expense", 4_400, "subs", "Gappy"))), "forgotten_subscription")).toHaveLength(0);
    expect(only(run(months.map((d) => tx(d, "expense", 4_400, "fun", "Cinema"))), "forgotten_subscription")).toHaveLength(0);
  });
  it("flags a recurring bill that rose more than 10%", () => {
    const amounts = [20_000, 20_000, 20_000, 24_000];
    const [f] = only(run(months.map((d, i) => tx(d, "expense", amounts[i], "util", "Spectranet internet"))), "recurring_increase");
    expect(money(f, "previous")).toBe(2_000_000);
    expect(money(f, "current")).toBe(2_400_000);
    expect(val(f, "increase_pct")).toBe(20);
    expect(money(f, "yearly_extra")).toBe(4_800_000);
  });
  it("does not flag a 5% rise or an unstable history", () => {
    expect(only(run(months.map((d, i) => tx(d, "expense", [20_000, 20_000, 20_000, 21_000][i], "util", "Net"))), "recurring_increase")).toHaveLength(0);
    expect(only(run(months.map((d, i) => tx(d, "expense", [10_000, 20_000, 30_000, 40_000][i], "util", "Net"))), "recurring_increase")).toHaveLength(0);
  });
});

describe("income-relative patterns", () => {
  it("lifestyle inflation: discretionary +50% while income is flat", () => {
    const txns: EngineTxn[] = [];
    for (const m of ["06", "07", "08", "09", "10", "11"]) txns.push(salary(`2026-${m}-25`));
    for (const m of ["06", "07", "08"]) txns.push(tx(`2026-${m}-10`, "expense", 100_000, "fun"));
    for (const m of ["09", "10", "11"]) txns.push(tx(`2026-${m}-10`, "expense", 150_000, "fun"));
    const [f] = only(run(txns), "lifestyle_inflation");
    expect(val(f, "spending_growth")).toBe(50);
    expect(val(f, "income_growth")).toBe(0);
    expect(money(f, "extra_monthly")).toBe(5_000_000);
  });
  it("lifestyle inflation: not flagged when income grew as fast", () => {
    const txns: EngineTxn[] = [];
    for (const m of ["06", "07", "08"]) txns.push(salary(`2026-${m}-25`, 400_000), tx(`2026-${m}-10`, "expense", 100_000, "fun"));
    for (const m of ["09", "10", "11"]) txns.push(salary(`2026-${m}-25`, 600_000), tx(`2026-${m}-10`, "expense", 150_000, "fun"));
    expect(only(run(txns), "lifestyle_inflation")).toHaveLength(0);
  });
  it("excess discretionary: 40% of November income on non-essentials", () => {
    const [f] = only(run([salary("2026-11-01"), tx("2026-11-05", "expense", 200_000, "fun"), tx("2026-11-06", "expense", 100_000, "rent")]), "excess_discretionary");
    expect(val(f, "share")).toBe(40);
    expect(money(f, "excess")).toBe(5_000_000);
    expect(val(f, "period")).toBe("November 2026");
  });
  it("excess discretionary: unknown-essential categories are not counted", () => {
    expect(only(run([salary("2026-11-01"), tx("2026-11-05", "expense", 400_000, "misc")]), "excess_discretionary")).toHaveLength(0);
  });
  it("impulse pattern: big non-essential spending in the 2 days after each payday", () => {
    const txns: EngineTxn[] = [...BASE()];
    for (const d of ["2026-09-25", "2026-10-25", "2026-11-25"]) txns.push(tx(d, "expense", 60_000, "fun"));
    // Usual: ₦1,000 a day on the other days.
    for (let i = 0; i < 90; i++) {
      const d = new Date(Date.UTC(2026, 11, 17 - i)).toISOString().slice(0, 10);
      if (!["2026-09-25", "2026-09-26", "2026-10-25", "2026-10-26", "2026-11-25", "2026-11-26"].includes(d)) txns.push(tx(d, "expense", 1_000, "eatout"));
    }
    const [f] = only(run(txns), "impulse_pattern");
    expect(f.confidence).toBe("needs_confirmation");
    expect(val(f, "spikes")).toBe(3);
    expect(val(f, "paydays")).toBe(3);
    expect(money(f, "usual_two_days")).toBe(200_000);
    expect(money(f, "average_after_payday")).toBe(6_000_000);
  });
});

describe("budgets, weekly spikes and trends", () => {
  const status = (state: "warning" | "over"): BudgetStatus & { name: string } => ({
    id: "b1", categoryId: null, name: "Overall", limit: 30_000_000, spent: state === "over" ? 33_000_000 : 25_000_000, remaining: state === "over" ? -3_000_000 : 5_000_000,
    utilisation: state === "over" ? 1.1 : 25 / 30, state, thresholdPct: 80, projected: 40_000_000, dailyAllowance: 333_333, daysLeft: 14,
  });
  it("budget at 80% and over 100% are separate findings", () => {
    const w = only(run([], { budgets: [status("warning")] }), "budget_exceeded")[0];
    const o = only(run([], { budgets: [status("over")] }), "budget_exceeded")[0];
    expect(dedupeKey(w)).toBe("budget_exceeded:overall:2026-12:warning");
    expect(dedupeKey(o)).toBe("budget_exceeded:overall:2026-12:over");
    expect(val(w, "used_pct")).toBe(83);
    expect(money(o, "over_by")).toBe(3_000_000);
  });
  it("irregular spending: last week far above the previous 11 weeks", () => {
    // Last complete week starts Monday 2026-12-07; the 11 before it had ₦20,000 each.
    const txns = Array.from({ length: 11 }, (_, i) => tx(new Date(Date.UTC(2026, 11, 7 - 7 * (i + 1) + 2)).toISOString().slice(0, 10), "expense", 20_000, "food"));
    txns.push(tx("2026-12-09", "expense", 60_000, "food"));
    const [f] = only(run(txns), "irregular_spend");
    expect(val(f, "week_start")).toBe("2026-12-07");
    expect(money(f, "usual_week")).toBe(2_000_000);
    expect(money(f, "week_total")).toBe(6_000_000);
  });
  it("rising obligations: fixed costs and debt share up 3 months running", () => {
    const txns: EngineTxn[] = [];
    [100_000, 120_000, 140_000, 160_000].forEach((rent, i) => {
      const m = String(8 + i).padStart(2, "0");
      txns.push(salary(`2026-${m}-25`), tx(`2026-${m}-02`, "expense", rent, "rent"), tx(`2026-${m}-03`, "debt_repayment", 20_000, null));
    });
    const [f] = only(run(txns), "rising_obligations");
    expect(val(f, "share_start")).toBe(24);
    expect(val(f, "share_end")).toBe(36);
    expect(money(f, "obligations")).toBe(18_000_000);
  });
  it("savings decline: savings rate down 3 months running", () => {
    const txns: EngineTxn[] = [];
    [100_000, 80_000, 60_000, 40_000].forEach((s, i) => {
      const m = String(8 + i).padStart(2, "0");
      txns.push(salary(`2026-${m}-25`), tx(`2026-${m}-26`, "savings_contribution", s, null));
    });
    const [f] = only(run(txns, { savingsTargetPct: 20 }), "savings_decline");
    expect(val(f, "rate_start")).toBe(20);
    expect(val(f, "rate_end")).toBe(8);
    expect(money(f, "shortfall")).toBe(6_000_000);
    expect(f.flags.hasTarget).toBe(true);
  });
  it("savings decline: a single bad month is not a trend", () => {
    const txns: EngineTxn[] = [];
    [100_000, 100_000, 100_000, 40_000].forEach((s, i) => {
      const m = String(8 + i).padStart(2, "0");
      txns.push(salary(`2026-${m}-25`), tx(`2026-${m}-26`, "savings_contribution", s, null));
    });
    expect(only(run(txns), "savings_decline")).toHaveLength(0);
  });
});

describe("guard rails", () => {
  it("transfers, savings and investments are never treated as spending", () => {
    const txns = [...BASE(), ...Array.from({ length: 15 }, (_, i) => ({ ...tx(`2026-12-${String(i + 1).padStart(2, "0")}`, "transfer", 3_000, null), is_essential: false }))];
    expect(run(txns)).toHaveLength(0);
  });
  it("an empty ledger produces no findings", () => {
    expect(run([])).toEqual([]);
  });
  it("orders confirmed findings first, then by money at stake", () => {
    const txns = [...BASE(), ...Array.from({ length: 12 }, (_, i) => tx(`2026-12-${String(i + 1).padStart(2, "0")}`, "expense", 3_000, "eatout"))];
    const fs = run([...txns, ...["2026-09-03", "2026-10-03", "2026-11-03", "2026-12-03"].map((d) => tx(d, "expense", 4_400, "subs", "Showmax"))]);
    expect(fs.map((f) => f.confidence)).toEqual(["confirmed", "needs_confirmation"]);
  });
  it("facts hash changes only when the numbers change", () => {
    const a = run([...BASE(), ...Array.from({ length: 12 }, (_, i) => tx(`2026-12-${String(i + 1).padStart(2, "0")}`, "expense", 3_000, "eatout"))])[0];
    const b = run([...BASE(), ...Array.from({ length: 12 }, (_, i) => tx(`2026-12-${String(i + 1).padStart(2, "0")}`, "expense", 3_000, "eatout"))])[0];
    const c = run([...BASE(), ...Array.from({ length: 13 }, (_, i) => tx(`2026-12-${String(i + 1).padStart(2, "0")}`, "expense", 3_000, "eatout"))])[0];
    expect(factsHash(a)).toBe(factsHash(b));
    expect(factsHash(a)).not.toBe(factsHash(c));
  });
});
