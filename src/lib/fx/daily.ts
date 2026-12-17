import { parseRate } from "@/lib/domain/transactions";

const SCALE = 10n ** 10n;

function toDecimal(scaled: bigint): string {
  const whole = scaled / SCALE;
  const frac = (scaled % SCALE).toString().padStart(10, "0").replace(/0+$/, "");
  return frac ? `${whole}.${frac}` : whole.toString();
}

/** A rate from the feed as a decimal string. Numbers in exponent form or with more than 10 places are rounded. */
export function rateString(n: unknown): string | null {
  if (typeof n !== "number" || !Number.isFinite(n) || n <= 0) return null;
  const s = n.toFixed(10);
  return parseRate(s) ? s.replace(/\.?0+$/, "") : null;
}

export type FxRow = { rate_date: string; base: string; quote: string; rate: string; source: string };

/**
 * Turns one feed snapshot quoted against a single base (1 BASE = r QUOTE) into a rate for every pair of the
 * app's currencies, once per pair (the lookup inverts as needed). Cross rates are computed in integers
 * scaled by 1e10, rounded half up, so no floating-point drift reaches stored figures.
 */
export function crossRates(feedBase: string, rates: Record<string, unknown>, codes: string[], date: string, source: string): FxRow[] {
  const scaled = new Map<string, bigint>();
  scaled.set(feedBase, SCALE);
  for (const c of codes) {
    if (c === feedBase) continue;
    const s = rateString(rates[c]);
    const v = s ? parseRate(s) : null;
    if (v) scaled.set(c, v);
  }
  const have = [...codes].filter((c) => scaled.has(c)).sort();
  const rows: FxRow[] = [];
  for (let i = 0; i < have.length; i++) {
    for (let j = i + 1; j < have.length; j++) {
      const a = have[i];
      const b = have[j];
      // 1 a = (rate_b / rate_a) b
      const num = scaled.get(b)! * SCALE;
      const den = scaled.get(a)!;
      const r = (num * 2n + den) / (2n * den);
      if (r > 0n) rows.push({ rate_date: date, base: a, quote: b, rate: toDecimal(r), source });
    }
  }
  return rows;
}

/**
 * Fetches today's rates from Open Exchange Rates (base USD on every plan). Returns null when no key is
 * configured or the feed fails; transactions then use a recent stored rate or ask the person for one.
 */
export async function fetchDailyRates(codes: string[], fetchImpl: typeof fetch = fetch): Promise<FxRow[] | null> {
  const key = process.env.FX_API_KEY;
  if (!key) return null;
  const url = new URL("https://openexchangerates.org/api/latest.json");
  url.searchParams.set("app_id", key);
  url.searchParams.set("symbols", codes.join(","));
  const res = await fetchImpl(url, { cache: "no-store", signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`FX feed returned ${res.status}`);
  const body = (await res.json()) as { timestamp?: number; base?: string; rates?: Record<string, unknown> };
  if (!body.rates || typeof body.base !== "string" || typeof body.timestamp !== "number") throw new Error("FX feed returned an unexpected shape");
  const date = new Date(body.timestamp * 1000).toISOString().slice(0, 10);
  return crossRates(body.base, body.rates, codes, date, "openexchangerates");
}
