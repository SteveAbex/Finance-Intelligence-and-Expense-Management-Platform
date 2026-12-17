/**
 * Deterministic financial metrics. Pure functions over ledger rows; every number on the dashboard,
 * in digests and in AI explanations comes from here. All amounts are base-currency minor units.
 */

export type LedgerRow = {
  kind: string;
  status?: string;
  occurred_on: string;
  base_amount_minor: number;
  base_interest_minor: number | null;
  category_id: string | null;
  from_wallet_id: string | null;
  to_wallet_id: string | null;
  deleted_at?: string | null;
};

export type WalletKind = { id: string; type: string };

export type PeriodTotals = {
  income: number;
  expenses: number;
  netCashFlow: number;
  savingsContributions: number;
  savingsWithdrawals: number;
  investments: number;
  debtRepaid: number;
  debtInterest: number;
  debtDrawn: number;
  refunds: number;
  transfers: number;
  /** null when there is no income in the period (a rate cannot be computed). */
  savingsRate: number | null;
};

const SAVINGS_TYPES = new Set(["savings", "investment"]);

export function periodTotals(rows: LedgerRow[], wallets: WalletKind[], from: string, to: string): PeriodTotals {
  const typeOf = new Map(wallets.map((w) => [w.id, w.type]));
  const t = { income: 0, expenseGross: 0, refunds: 0, interest: 0, savingsIn: 0, savingsOut: 0, investments: 0, debtRepaid: 0, debtDrawn: 0, transfers: 0 };
  for (const r of rows) {
    if (r.deleted_at || (r.status && r.status !== "posted")) continue;
    if (r.occurred_on < from || r.occurred_on > to) continue;
    const amt = r.base_amount_minor;
    switch (r.kind) {
      case "income": t.income += amt; break;
      case "expense": t.expenseGross += amt; break;
      case "refund": t.refunds += amt; break;
      case "savings_contribution": t.savingsIn += amt; break;
      case "investment": t.investments += amt; break;
      case "debt_repayment":
        t.interest += r.base_interest_minor ?? 0;
        t.debtRepaid += amt - (r.base_interest_minor ?? 0);
        break;
      case "debt_drawdown": t.debtDrawn += amt; break;
      case "transfer": {
        const fromType = r.from_wallet_id ? typeOf.get(r.from_wallet_id) : undefined;
        const toType = r.to_wallet_id ? typeOf.get(r.to_wallet_id) : undefined;
        // Money moved out of savings/investments into spending accounts counts against the savings rate.
        if (fromType && SAVINGS_TYPES.has(fromType) && !(toType && SAVINGS_TYPES.has(toType))) t.savingsOut += amt;
        else if (toType === "savings" && !(fromType && SAVINGS_TYPES.has(fromType))) t.savingsIn += amt;
        else t.transfers += amt;
        break;
      }
      default: break; // adjustments are excluded from metrics
    }
  }
  const expenses = t.expenseGross - t.refunds + t.interest;
  const saved = t.savingsIn + t.investments - t.savingsOut;
  return {
    income: t.income,
    expenses,
    netCashFlow: t.income - expenses,
    savingsContributions: t.savingsIn,
    savingsWithdrawals: t.savingsOut,
    investments: t.investments,
    debtRepaid: t.debtRepaid,
    debtInterest: t.interest,
    debtDrawn: t.debtDrawn,
    refunds: t.refunds,
    transfers: t.transfers,
    savingsRate: t.income > 0 ? saved / t.income : null,
  };
}

/** (current - previous) / previous; null when there is no previous value to compare with. */
export function periodChange(current: number, previous: number): number | null {
  if (previous === 0) return null;
  return (current - previous) / Math.abs(previous);
}

/** Expense per category, net of refunds, with each category's share of total expenses. */
export function categoryBreakdown(rows: LedgerRow[], from: string, to: string) {
  const sums = new Map<string, number>();
  for (const r of rows) {
    if (r.deleted_at || (r.status && r.status !== "posted") || r.occurred_on < from || r.occurred_on > to) continue;
    if (r.kind !== "expense" && r.kind !== "refund") continue;
    const key = r.category_id ?? "uncategorised";
    sums.set(key, (sums.get(key) ?? 0) + (r.kind === "expense" ? r.base_amount_minor : -r.base_amount_minor));
  }
  const total = [...sums.values()].reduce((a, b) => a + b, 0);
  return [...sums.entries()]
    .map(([categoryId, amount]) => ({ categoryId, amount, share: total > 0 ? amount / total : 0 }))
    .sort((a, b) => b.amount - a.amount);
}
