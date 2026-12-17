/**
 * Dashboard calculations: periods, time series and breakdowns. Pure functions over summary rows
 * (see public.ledger_summary). All amounts are base-currency minor units.
 */
import { addDays } from "@/lib/domain/transactions";
import { periodTotals, type LedgerRow, type WalletKind } from "@/lib/domain/metrics";

export const PERIOD_PRESETS = [
  { value: "day", label: "Today" },
  { value: "week", label: "This week" },
  { value: "month", label: "This month" },
  { value: "quarter", label: "This quarter" },
  { value: "year", label: "This year" },
  { value: "custom", label: "Custom" },
] as const;

export type Preset = (typeof PERIOD_PRESETS)[number]["value"];
export type Bucket = "day" | "week" | "month";

export type Period = {
  preset: Preset;
  from: string;
  to: string;
  prevFrom: string;
  prevTo: string;
  bucket: Bucket;
  /** Start of the 12-month trend window that ends with the period's last month. */
  trendFrom: string;
  label: string;
};

export type SummaryRow = LedgerRow & {
  payment_method: string | null;
  is_essential: boolean | null;
  is_fixed: boolean | null;
  txn_count: number;
};

const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function parts(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  return { y, m, d };
}
function iso(y: number, m: number, d: number) {
  return new Date(Date.UTC(y, m - 1, d)).toISOString().slice(0, 10);
}
export function startOfMonth(d: string) {
  const { y, m } = parts(d);
  return iso(y, m, 1);
}
export function endOfMonth(d: string) {
  const { y, m } = parts(d);
  return iso(y, m + 1, 0);
}
export function addMonths(d: string, n: number) {
  const { y, m } = parts(d);
  return iso(y, m + n, 1);
}
/** Monday-based week start. */
export function startOfWeek(d: string) {
  const day = new Date(d + "T00:00:00Z").getUTCDay();
  return addDays(d, -((day + 6) % 7));
}
export function daysBetween(from: string, to: string) {
  return Math.round((Date.parse(to + "T00:00:00Z") - Date.parse(from + "T00:00:00Z")) / 86_400_000) + 1;
}

/** Quarter and year follow the user's financial year (fyStartMonth 1 = January). */
export function resolvePeriod(preset: string, today: string, fyStartMonth = 1, customFrom?: string, customTo?: string): Period {
  const { y, m } = parts(today);
  let from: string;
  let to: string;
  let prevFrom: string;
  let prevTo: string;
  let p: Preset = (PERIOD_PRESETS.some((x) => x.value === preset) ? preset : "month") as Preset;
  const fyOffset = (m - fyStartMonth + 12) % 12; // months since the financial year started
  switch (p) {
    case "day":
      from = to = today;
      prevFrom = prevTo = addDays(today, -1);
      break;
    case "week":
      from = startOfWeek(today);
      to = addDays(from, 6);
      prevFrom = addDays(from, -7);
      prevTo = addDays(from, -1);
      break;
    case "quarter": {
      from = addMonths(iso(y, m, 1), -(fyOffset % 3));
      to = endOfMonth(addMonths(from, 2));
      prevFrom = addMonths(from, -3);
      prevTo = addDays(from, -1);
      break;
    }
    case "year":
      from = addMonths(iso(y, m, 1), -fyOffset);
      to = endOfMonth(addMonths(from, 11));
      prevFrom = addMonths(from, -12);
      prevTo = addDays(from, -1);
      break;
    case "custom": {
      const ok = (s?: string) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));
      if (ok(customFrom) && ok(customTo) && customFrom! <= customTo! && daysBetween(customFrom!, customTo!) <= 3660) {
        from = customFrom!;
        to = customTo!;
        const len = daysBetween(from, to);
        prevTo = addDays(from, -1);
        prevFrom = addDays(prevTo, -(len - 1));
        break;
      }
      p = "month";
    }
    // falls through to the month default when the custom range is invalid
    default:
      from = iso(y, m, 1);
      to = endOfMonth(from);
      prevFrom = addMonths(from, -1);
      prevTo = addDays(from, -1);
  }
  const len = daysBetween(from, to);
  const bucket: Bucket = len <= 31 ? "day" : len <= 120 ? "week" : "month";
  const trendFrom = addMonths(startOfMonth(to), -11);
  const fmt = (d: string) => {
    const x = parts(d);
    return `${x.d} ${MONTH_SHORT[x.m - 1]} ${x.y}`;
  };
  const label = from === to ? fmt(from) : `${fmt(from)} – ${fmt(to)}`;
  return { preset: p, from, to, prevFrom, prevTo, bucket: p === "day" || p === "week" ? "day" : bucket, trendFrom, label };
}

export function bucketKey(date: string, bucket: Bucket) {
  if (bucket === "day") return date;
  if (bucket === "week") return startOfWeek(date);
  return startOfMonth(date);
}

export function bucketLabel(key: string, bucket: Bucket) {
  const { y, m, d } = parts(key);
  if (bucket === "month") return `${MONTH_SHORT[m - 1]} ${String(y).slice(2)}`;
  return `${d} ${MONTH_SHORT[m - 1]}`;
}

/** Every bucket key between from and to, so empty periods still appear on charts. */
export function bucketKeys(from: string, to: string, bucket: Bucket): string[] {
  const keys: string[] = [];
  let k = bucketKey(from, bucket);
  while (k <= to) {
    keys.push(k);
    k = bucket === "day" ? addDays(k, 1) : bucket === "week" ? addDays(k, 7) : addMonths(k, 1);
  }
  return keys;
}

export type SeriesPoint = { key: string; label: string; income: number; expenses: number; net: number; saved: number };

/** Income, expenses, net cash flow and net saving per bucket (same rules as periodTotals). */
export function cashFlowSeries(rows: LedgerRow[], wallets: WalletKind[], from: string, to: string, bucket: Bucket): SeriesPoint[] {
  const groups = new Map<string, LedgerRow[]>();
  for (const r of rows) {
    if (r.occurred_on < from || r.occurred_on > to) continue;
    const k = bucketKey(r.occurred_on, bucket);
    (groups.get(k) ?? groups.set(k, []).get(k)!).push(r);
  }
  return bucketKeys(from, to, bucket).map((k) => {
    const t = periodTotals(groups.get(k) ?? [], wallets, from, to);
    return {
      key: k,
      label: bucketLabel(k, bucket),
      income: t.income,
      expenses: t.expenses,
      net: t.netCashFlow,
      saved: t.savingsContributions + t.investments - t.savingsWithdrawals,
    };
  });
}

/** Net expense (expenses minus refunds, plus debt interest) grouped by a key function. */
function expenseBy(rows: SummaryRow[], from: string, to: string, keyOf: (r: SummaryRow) => string, includeRefunds = true) {
  const sums = new Map<string, number>();
  for (const r of rows) {
    if (r.occurred_on < from || r.occurred_on > to) continue;
    let amt = 0;
    if (r.kind === "expense") amt = r.base_amount_minor;
    else if (r.kind === "refund" && includeRefunds) amt = -r.base_amount_minor;
    else if (r.kind === "debt_repayment") amt = r.base_interest_minor ?? 0;
    if (amt === 0) continue;
    const k = r.kind === "debt_repayment" ? "__interest" : keyOf(r);
    sums.set(k, (sums.get(k) ?? 0) + amt);
  }
  const total = [...sums.values()].reduce((a, b) => a + b, 0);
  return [...sums.entries()]
    .filter(([, v]) => v > 0)
    .map(([key, amount]) => ({ key, amount, share: total > 0 ? amount / total : 0 }))
    .sort((a, b) => b.amount - a.amount);
}

export type Slice = { key: string; amount: number; share: number };

/** Refunds carry no payment method, so this view shows gross spending (before refunds). */
export function spendingByPaymentMethod(rows: SummaryRow[], from: string, to: string): Slice[] {
  return expenseBy(rows, from, to, (r) => r.payment_method ?? "unspecified", false);
}
export function spendingByFlag(rows: SummaryRow[], from: string, to: string, flag: "is_essential" | "is_fixed"): Slice[] {
  return expenseBy(rows, from, to, (r) => (r[flag] === null ? "unknown" : r[flag] ? "yes" : "no"));
}
/** Rolls subcategories up to their parent so the chart stays readable. */
export function spendingByCategory(rows: SummaryRow[], from: string, to: string, parentOf: Map<string, string | null>): Slice[] {
  return expenseBy(rows, from, to, (r) => (r.category_id ? parentOf.get(r.category_id) ?? r.category_id : "uncategorised"));
}

/** Keeps the largest n slices and folds the rest into "other". */
export function topWithOther(slices: Slice[], n: number): Slice[] {
  if (slices.length <= n) return slices;
  const head = slices.slice(0, n);
  const rest = slices.slice(n);
  return [...head, { key: "__other", amount: rest.reduce((a, s) => a + s.amount, 0), share: rest.reduce((a, s) => a + s.share, 0) }];
}

export type WalletBalance = { id: string; type: string; currency: string; balance: number };

/**
 * Balance of each wallet at the end of each date in `dates`, from today's balance minus later movements.
 * flows: net movement per wallet per day (wallet currency), for days after the earliest date.
 */
export function balancesAt(wallets: WalletBalance[], flows: { wallet_id: string; occurred_on: string; net_minor: number }[], dates: string[]) {
  return dates.map((d) => {
    const out = new Map<string, number>();
    for (const w of wallets) out.set(w.id, w.balance);
    for (const f of flows) if (f.occurred_on > d && out.has(f.wallet_id)) out.set(f.wallet_id, out.get(f.wallet_id)! - f.net_minor);
    return { date: d, balances: out };
  });
}

/** Converts a wallet balance to base minor units with a decimal rate (1 wallet unit = rate base units). */
export function toBase(amountMinor: number, fromUnits: number, toUnits: number, rate: number) {
  return Math.round((amountMinor / 10 ** fromUnits) * rate * 10 ** toUnits);
}

export type NetPosition = {
  available: number;
  savings: number;
  debt: number;
  netWorth: number;
  /** Wallets left out because no exchange rate to the base currency is known. */
  unconverted: string[];
};

const AVAILABLE = new Set(["cash", "bank", "digital_wallet"]);
const SAVINGS = new Set(["savings", "investment"]);
const DEBT = new Set(["loan", "credit_card"]);

export function netPosition(
  wallets: (WalletBalance & { name: string })[],
  base: { code: string; minor_units: number },
  unitsOf: (code: string) => number,
  rateOf: (code: string) => number | null,
): NetPosition {
  const p: NetPosition = { available: 0, savings: 0, debt: 0, netWorth: 0, unconverted: [] };
  for (const w of wallets) {
    let v: number;
    if (w.currency === base.code) v = w.balance;
    else {
      const r = rateOf(w.currency);
      if (r === null) {
        p.unconverted.push(w.name);
        continue;
      }
      v = toBase(w.balance, unitsOf(w.currency), base.minor_units, r);
    }
    if (AVAILABLE.has(w.type)) p.available += v;
    else if (SAVINGS.has(w.type)) p.savings += v;
    else if (DEBT.has(w.type)) p.debt += v;
  }
  p.netWorth = p.available + p.savings - p.debt;
  return p;
}

/** Budget for a period from a monthly figure: exact for calendar months, otherwise prorated by days. */
export function periodBudget(monthlyMinor: number, from: string, to: string): { amount: number; prorated: boolean } {
  if (from === startOfMonth(from) && to === endOfMonth(from)) return { amount: monthlyMinor, prorated: false };
  // Whole months in a row (quarter, year) are exact multiples.
  if (from === startOfMonth(from) && to === endOfMonth(to)) {
    const a = parts(from);
    const b = parts(to);
    return { amount: monthlyMinor * ((b.y - a.y) * 12 + (b.m - a.m) + 1), prorated: false };
  }
  return { amount: Math.round((monthlyMinor * 12 * daysBetween(from, to)) / 365), prorated: true };
}

/** Share as a percentage: one decimal under 10%, whole numbers above. */
export function pct(share: number) {
  return `${(share * 100).toFixed(Math.abs(share) < 0.1 ? 1 : 0)}%`;
}
