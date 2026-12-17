import { expect, test } from "@playwright/test";
import { admin, createOnboardedUser, signIn, uniqueEmail } from "./helpers";

// Large-ledger check: 20,000 transactions over two years for one user.
const ROWS = 20_000;
const password = "Perf2026Ledger!";
const email = uniqueEmail("perf");
let userId = "";

test.beforeAll(async () => {
  test.setTimeout(180_000);
  userId = (await createOnboardedUser(email, password)).id;
  const a = admin();
  const ws = (await a.from("workspaces").select("id").eq("created_by", userId).single()).data!.id;
  const cash = (await a.from("wallets").select("id").eq("workspace_id", ws).eq("name", "Cash").single()).data!.id;
  const { data: cats } = await a.from("categories").select("id, applies_to").eq("workspace_id", ws).in("applies_to", ["expense", "income"]);
  const expense = cats!.filter((c) => c.applies_to === "expense").map((c) => c.id);
  const income = cats!.filter((c) => c.applies_to === "income").map((c) => c.id);
  const start = Date.UTC(2025, 0, 1);
  const methods = ["cash", "card", "pos", "bank_transfer", "ussd"];
  for (let b = 0; b < ROWS; b += 1000) {
    const batch = Array.from({ length: 1000 }, (_, j) => {
      const i = b + j;
      const day = new Date(start + (i % 715) * 86_400_000).toISOString().slice(0, 10);
      const isIncome = i % 25 === 0;
      const amt = isIncome ? 25_000_000 + (i % 7) * 100_000 : 50_000 + ((i * 7919) % 2_000_000);
      return {
        workspace_id: ws, created_by: userId, kind: isIncome ? "income" : "expense", occurred_on: day, description: `Perf ${i}`,
        from_wallet_id: isIncome ? null : cash, to_wallet_id: isIncome ? cash : null,
        from_amount_minor: isIncome ? null : amt, to_amount_minor: isIncome ? amt : null,
        category_id: isIncome ? income[i % income.length] : expense[i % expense.length],
        original_amount_minor: amt, original_currency: "NGN", base_amount_minor: amt, base_currency: "NGN",
        payment_method: isIncome ? null : methods[i % methods.length], dedupe_hash: `perf-${i}`,
      };
    });
    const { error } = await a.from("transactions").insert(batch);
    if (error) throw error;
  }
});

test.afterAll(async () => {
  if (userId) await admin().auth.admin.deleteUser(userId);
});

test("dashboard and transaction list stay fast with 20,000 transactions", async ({ page }) => {
  await signIn(page, email, password);
  const timings: Record<string, number> = {};
  for (const path of ["/home?period=month", "/home?period=year", "/home?period=custom&from=2025-01-01&to=2026-12-31", "/transactions", "/transactions?q=Perf+1999"]) {
    await page.goto(path); // warm
    const t0 = Date.now();
    const res = await page.goto(path);
    timings[path] = Date.now() - t0;
    expect(res?.status()).toBe(200);
  }
  const t0 = Date.now();
  const csv = await page.request.get("/api/transactions/export?format=csv");
  timings["export csv"] = Date.now() - t0;
  expect((await csv.text()).split("\r\n").length).toBeGreaterThan(ROWS);
  console.log("TIMINGS_MS", JSON.stringify(timings));
  for (const [path, ms] of Object.entries(timings)) expect(ms, path).toBeLessThan(path === "export csv" ? 15_000 : 3_000);
});
