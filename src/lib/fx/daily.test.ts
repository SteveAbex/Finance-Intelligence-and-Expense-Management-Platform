import { describe, expect, it, vi, afterEach } from "vitest";
import { crossRates, fetchDailyRates, rateString } from "./daily";

describe("daily FX rates", () => {
  const rates = { NGN: 1550.25, GBP: 0.79, EUR: 0.92, KES: 129.5 };
  it("builds one row per pair with exact cross rates", () => {
    const rows = crossRates("USD", rates, ["NGN", "USD", "GBP", "EUR", "KES"], "2026-12-17", "test");
    expect(rows).toHaveLength(10);
    expect(rows.find((r) => r.base === "NGN" && r.quote === "USD")?.rate).toBe("0.0006450572");
    expect(rows.find((r) => r.base === "GBP" && r.quote === "NGN")?.rate).toBe("1962.3417721519");
    expect(rows.find((r) => r.base === "EUR" && r.quote === "USD")?.rate).toBe("1.0869565217");
    for (const r of rows) expect(r.base < r.quote).toBe(true);
  });
  it("skips missing, zero or invalid rates", () => {
    const rows = crossRates("USD", { NGN: 0, GBP: "x", EUR: -1 }, ["NGN", "USD", "GBP", "EUR"], "2026-12-17", "t");
    expect(rows).toEqual([]);
    expect(rateString(1e-12)).toBeNull();
    expect(rateString(Infinity)).toBeNull();
  });
  afterEach(() => vi.unstubAllEnvs());
  it("does nothing without a key and parses the feed with a key", async () => {
    vi.stubEnv("FX_API_KEY", "");
    expect(await fetchDailyRates(["NGN", "USD"])).toBeNull();
    vi.stubEnv("FX_API_KEY", "k");
    const f = vi.fn(async (url: URL | RequestInfo) => {
      expect(String(url)).toContain("symbols=NGN%2CUSD");
      return new Response(JSON.stringify({ timestamp: 1797465600, base: "USD", rates: { NGN: 1550.25 } }));
    });
    const rows = await fetchDailyRates(["NGN", "USD"], f as unknown as typeof fetch);
    expect(rows).toEqual([{ rate_date: "2026-12-17", base: "NGN", quote: "USD", rate: "0.0006450572", source: "openexchangerates" }]);
  });
  it("throws on a failed feed so the job logs it", async () => {
    vi.stubEnv("FX_API_KEY", "k");
    await expect(fetchDailyRates(["NGN"], (async () => new Response("", { status: 500 })) as unknown as typeof fetch)).rejects.toThrow(/500/);
  });
});
