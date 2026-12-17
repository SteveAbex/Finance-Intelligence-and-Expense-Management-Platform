import "server-only";
import {
  addMonths, balancesAt, bucketKeys, cashFlowSeries, endOfMonth, netPosition, periodBudget, resolvePeriod,
  spendingByCategory, spendingByFlag, spendingByPaymentMethod, topWithOther, type SummaryRow,
} from "@/lib/domain/dashboard";
import { periodChange, periodTotals } from "@/lib/domain/metrics";
import { addDays } from "@/lib/domain/transactions";
import { loadLedger, rateLookup } from "@/lib/ledger/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type DashboardParams = { period?: string; from?: string; to?: string; wallet?: string };

const METHOD_ORDER = ["bank_transfer", "card", "cash", "pos", "ussd", "mobile_money", "direct_debit", "cheque", "other", "unspecified", "__interest"];
const METHOD_LABEL: Record<string, string> = {
  cash: "Cash", card: "Card", bank_transfer: "Bank transfer", pos: "POS", ussd: "USSD", mobile_money: "Mobile money",
  direct_debit: "Direct debit", cheque: "Cheque", other: "Other", unspecified: "Not specified", __interest: "Debt interest",
};

/**
 * Loads everything the dashboard shows. Every figure is computed by the deterministic functions in
 * lib/domain from the caller's own ledger (row-level security applies to every query).
 */
export async function loadDashboard(params: DashboardParams) {
  const ledger = await loadLedger();
  const { supabase, workspace, profile, wallets, categories, currencies, baseCurrency, today } = ledger;
  const period = resolvePeriod(params.period ?? "month", today, profile.fy_start_month ?? 1, params.from, params.to);
  const walletFilter = params.wallet && UUID.test(params.wallet) && wallets.some((w) => w.id === params.wallet) ? params.wallet : "";

  const earliest = [period.prevFrom, period.trendFrom].sort()[0];
  const [summary, balances, flows, overall] = await Promise.all([
    supabase.rpc("ledger_summary", { p_workspace: workspace.id, p_from: earliest, p_to: period.to }),
    supabase.from("wallet_balances").select("wallet_id, balance_minor, currency, type").eq("workspace_id", workspace.id),
    supabase.rpc("wallet_daily_flows", { p_workspace: workspace.id, p_after: addDays(period.trendFrom, -1) }),
    supabase.from("budgets").select("amount_minor").eq("workspace_id", workspace.id).is("category_id", null).maybeSingle(),
  ]);
  if (summary.error || balances.error || flows.error) throw new Error("Could not load dashboard data");

  let rows: SummaryRow[] = summary.data.map((r) => ({ ...r, base_amount_minor: Number(r.base_amount_minor), base_interest_minor: Number(r.base_interest_minor) }));
  if (walletFilter) rows = rows.filter((r) => r.from_wallet_id === walletFilter || r.to_wallet_id === walletFilter);

  const walletKinds = wallets.map((w) => ({ id: w.id, type: w.type }));
  const current = periodTotals(rows, walletKinds, period.from, period.to);
  const previous = periodTotals(rows, walletKinds, period.prevFrom, period.prevTo);

  const base = currencies.find((c) => c.code === baseCurrency)!;
  const unitsOf = (code: string) => currencies.find((c) => c.code === code)?.minor_units ?? 2;
  const foreign = [...new Set(wallets.map((w) => w.currency).filter((c) => c !== baseCurrency))];
  const lookup = rateLookup(supabase);
  const rates = new Map<string, number | null>();
  await Promise.all(foreign.map(async (c) => rates.set(c, Number((await lookup(c, baseCurrency, today))?.rate ?? NaN) || null)));
  const rateOf = (c: string) => (c === baseCurrency ? 1 : rates.get(c) ?? null);

  const balanceOf = new Map(balances.data.map((b) => [b.wallet_id, Number(b.balance_minor ?? 0)]));
  const active = wallets.filter((w) => !w.archived_at || (balanceOf.get(w.id) ?? 0) !== 0);
  const walletBalances = active.map((w) => ({ id: w.id, name: w.name, type: w.type, currency: w.currency, balance: balanceOf.get(w.id) ?? 0 }));
  const position = netPosition(walletBalances, base, unitsOf, rateOf);

  // Savings growth: savings + investment balances at each month end of the trend window (today's rates).
  const monthEnds = bucketKeys(period.trendFrom, period.to, "month").map((m) => (endOfMonth(m) > today ? today : endOfMonth(m)));
  const savingsWallets = walletBalances.filter((w) => w.type === "savings" || w.type === "investment");
  const flowRows = flows.data.map((f) => ({ wallet_id: f.wallet_id, occurred_on: f.occurred_on, net_minor: Number(f.net_minor) }));
  const savingsGrowth = balancesAt(savingsWallets, flowRows, monthEnds).map(({ date, balances: b }) => {
    let total = 0;
    for (const w of savingsWallets) {
      const r = rateOf(w.currency);
      if (r === null) continue;
      const v = b.get(w.id) ?? 0;
      total += w.currency === baseCurrency ? v : Math.round((v / 10 ** unitsOf(w.currency)) * r * 10 ** base.minor_units);
    }
    return { key: date, label: new Date(date + "T00:00:00Z").toLocaleDateString("en-GB", { month: "short", year: "2-digit", timeZone: "UTC" }), saved: total };
  });

  const parentOf = new Map(categories.map((c) => [c.id, c.parent_id]));
  const catName = new Map(categories.map((c) => [c.id, c.name]));
  // Colour follows the item, not its rank, so a slice keeps its colour as amounts change.
  const named = (slices: ReturnType<typeof topWithOther>, name: (k: string) => string, color?: (k: string) => number) =>
    slices.map((s) => ({ ...s, label: name(s.key), ...(color ? { color: color(s.key) } : {}) }));
  const flagColor = (k: string) => ({ yes: 1, no: 2, __interest: 7 })[k] ?? 4;
  const methodColor = (k: string) => (Math.max(0, METHOD_ORDER.indexOf(k)) % 8) + 1;
  const catLabel = (k: string) => (k === "__interest" ? "Debt interest" : k === "__other" ? "Other categories" : catName.get(k) ?? "Uncategorised");
  const byCategory = named(topWithOther(spendingByCategory(rows, period.from, period.to, parentOf), 7), catLabel);
  const byMethod = named(spendingByPaymentMethod(rows, period.from, period.to), (k) => METHOD_LABEL[k] ?? k, methodColor);
  const flagLabel = (yes: string, no: string) => (k: string) => (k === "yes" ? yes : k === "no" ? no : k === "__interest" ? "Debt interest" : "Not set");
  const byEssential = named(spendingByFlag(rows, period.from, period.to, "is_essential"), flagLabel("Essential", "Discretionary"), flagColor);
  const byFixed = named(spendingByFlag(rows, period.from, period.to, "is_fixed"), flagLabel("Fixed", "Variable"), flagColor);

  const monthlyBudget = overall.data ? Number(overall.data.amount_minor) : null;
  const budget = monthlyBudget ? periodBudget(monthlyBudget, period.from, period.to) : null;

  return {
    period,
    walletFilter,
    base,
    currencies,
    wallets: active.map((w) => ({ id: w.id, name: w.name })),
    current,
    previous,
    change: {
      income: periodChange(current.income, previous.income),
      expenses: periodChange(current.expenses, previous.expenses),
      netCashFlow: periodChange(current.netCashFlow, previous.netCashFlow),
    },
    position,
    budget: budget ? { ...budget, used: current.expenses, utilisation: budget.amount > 0 ? current.expenses / budget.amount : null } : null,
    periodSeries: cashFlowSeries(rows, walletKinds, period.from, period.to, period.bucket),
    monthlyTrend: cashFlowSeries(rows, walletKinds, period.trendFrom, endOfMonth(period.to), "month"),
    savingsGrowth,
    byCategory,
    byMethod,
    byEssential,
    byFixed,
    hasData: rows.length > 0,
    trendRange: { from: period.trendFrom, to: endOfMonth(addMonths(period.trendFrom, 11)) },
    workspaceId: workspace.id,
  };
}

export type DashboardData = Awaited<ReturnType<typeof loadDashboard>>;
