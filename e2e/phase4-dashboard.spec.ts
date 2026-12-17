import { expect, test } from "@playwright/test";
import { admin, createOnboardedUser, signIn, uniqueEmail } from "./helpers";

test.describe.configure({ mode: "serial" });

const password = "Kano2026Dashboard";
const email = uniqueEmail("ngozi");
let userId = "";
let ws = "";
const W: Record<string, string> = {};
const C: Record<string, string> = {};

// Dates in the user's time zone (Africa/Lagos).
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos" }).format(new Date());
const [ty, tm] = today.split("-").map(Number);
const thisMonth1 = `${ty}-${String(tm).padStart(2, "0")}-01`;
const prev = new Date(Date.UTC(ty, tm - 2, 15)).toISOString().slice(0, 10);

let n = 0;
function txn(o: Record<string, unknown>) {
  const amt = o.amount as number;
  const r: Record<string, unknown> = {
    workspace_id: ws, created_by: userId, original_currency: "NGN", base_currency: "NGN",
    original_amount_minor: amt, base_amount_minor: amt, dedupe_hash: `e2e4-${n++}`, ...o,
  };
  if (r.from_wallet_id) r.from_amount_minor = amt;
  if (r.to_wallet_id) r.to_amount_minor = o.to_amount ?? amt;
  delete r.amount;
  delete r.to_amount;
  return r;
}

test.beforeAll(async () => {
  userId = (await createOnboardedUser(email, password)).id;
  const a = admin();
  ws = (await a.from("workspaces").select("id").eq("created_by", userId).single()).data!.id;
  W.cash = (await a.from("wallets").select("id").eq("workspace_id", ws).eq("name", "Cash").single()).data!.id;
  const { data: ws2, error } = await a.from("wallets").insert([
    { workspace_id: ws, name: "Access Bank", type: "bank", currency: "NGN", opening_balance_minor: 10_000_000, opening_date: "2025-01-01" },
    { workspace_id: ws, name: "Cowrywise", type: "savings", currency: "NGN", opening_balance_minor: 0, opening_date: "2025-01-01" },
    { workspace_id: ws, name: "Car loan", type: "loan", currency: "NGN", opening_balance_minor: 50_000_000, opening_date: "2025-01-01" },
  ]).select("id, name");
  if (error) throw error;
  for (const w of ws2!) W[w.name] = w.id;
  const { data: cats } = await a.from("categories").select("id, name").eq("workspace_id", ws);
  for (const c of cats!) C[c.name] = c.id;

  const bank = W["Access Bank"];
  const { error: e2 } = await a.from("transactions").insert([
    // Previous month
    txn({ kind: "income", occurred_on: prev, description: "November salary", to_wallet_id: bank, category_id: C.Salary, amount: 60_000_000 }),
    txn({ kind: "expense", occurred_on: prev, description: "Big shop", from_wallet_id: bank, category_id: C.Groceries, amount: 21_000_000, payment_method: "card" }),
    // This month (controlled dataset)
    txn({ kind: "income", occurred_on: thisMonth1, description: "Salary", to_wallet_id: bank, category_id: C.Salary, amount: 65_000_000 }),
    txn({ kind: "expense", occurred_on: thisMonth1, description: "Rent", from_wallet_id: bank, category_id: C["Rent and accommodation"], amount: 12_000_000, payment_method: "bank_transfer" }),
    txn({ kind: "expense", occurred_on: thisMonth1, description: "Mile 12 market", from_wallet_id: W.cash, category_id: C.Groceries, amount: 4_500_000, payment_method: "cash" }),
    txn({ kind: "expense", occurred_on: thisMonth1, description: "Restaurant", from_wallet_id: bank, category_id: C["Eating out"], amount: 2_500_000, payment_method: "card" }),
    txn({ kind: "refund", occurred_on: thisMonth1, description: "Restaurant refund", to_wallet_id: bank, category_id: C["Eating out"], amount: 500_000 }),
    txn({ kind: "transfer", occurred_on: thisMonth1, description: "ATM withdrawal", from_wallet_id: bank, to_wallet_id: W.cash, amount: 2_000_000 }),
    txn({ kind: "savings_contribution", occurred_on: thisMonth1, description: "Cowrywise", from_wallet_id: bank, to_wallet_id: W.Cowrywise, category_id: C.Savings, amount: 5_000_000 }),
    txn({ kind: "debt_repayment", occurred_on: thisMonth1, description: "Car loan", from_wallet_id: bank, to_wallet_id: W["Car loan"], category_id: C["Debt repayment"],
      amount: 3_000_000, to_amount: 2_600_000, principal_minor: 2_600_000, interest_minor: 400_000, base_interest_minor: 400_000, payment_method: "direct_debit" }),
  ]);
  if (e2) throw e2;
});

test("overview figures match the hand-calculated values", async ({ page }) => {
  await signIn(page, email, password);
  await page.goto("/home?period=month");
  // Income 650,000 (prev 600,000: +8.3%). Expenses 120,000 + 45,000 + 25,000 − 5,000 + 4,000 interest = 189,000 (prev 210,000: −10.0%).
  await expect(page.getByTestId("stat-income")).toContainText("₦650,000.00");
  await expect(page.getByTestId("stat-income")).toContainText("▲ 8.3%");
  await expect(page.getByTestId("stat-expenses")).toContainText("₦189,000.00");
  await expect(page.getByTestId("stat-expenses")).toContainText("▼ 10.0%");
  await expect(page.getByTestId("stat-net")).toContainText("₦461,000.00");
  await expect(page.getByTestId("stat-savings-rate")).toContainText("7.7%"); // 50,000 / 650,000
  // Bank: 100,000 + 600,000 − 210,000 + 650,000 − 120,000 − 25,000 + 5,000 − 20,000 − 50,000 − 30,000 = 900,000; cash 25,000 − 45,000 + 20,000 = 0.
  await expect(page.getByTestId("stat-available")).toContainText("₦900,000.00");
  await expect(page.getByTestId("stat-savings")).toContainText("₦50,000.00");
  await expect(page.getByTestId("stat-debt")).toContainText("₦474,000.00"); // 500,000 − 26,000 principal
  await expect(page.getByTestId("stat-budget")).toContainText("47%"); // 189,000 / 400,000
  await expect(page.getByTestId("balance-Car loan")).toHaveText("₦474,000.00");
});

test("charts show categories, payment methods and spending types", async ({ page }) => {
  await signIn(page, email, password);
  await page.goto("/home?period=month");
  const cats = page.getByRole("region", { name: "Spending by category" });
  await expect(cats.getByText("Rent and accommodation").first()).toBeVisible();
  await expect(cats.getByText("Food and groceries").first()).toBeVisible(); // groceries + eating out rolled up: 45,000 + 25,000 − 5,000
  await expect(cats.getByText("₦65,000.00").first()).toBeVisible();
  await expect(cats.getByText("63%").first()).toBeVisible(); // 120,000 / 189,000
  const ess = page.getByRole("region", { name: "Essential versus discretionary" });
  await expect(ess.getByText("₦165,000.00").first()).toBeVisible(); // rent 120,000 + groceries 45,000
  await expect(ess.getByText("₦20,000.00").first()).toBeVisible(); // eating out 25,000 − 5,000 refund
  const pm = page.getByRole("region", { name: "Spending by payment method" });
  await expect(pm.getByText("Bank transfer").first()).toBeVisible();
  await expect(pm.getByText("₦25,000.00").first()).toBeVisible(); // card this month only
  const ie = page.getByRole("region", { name: "Income versus expenses" });
  await ie.getByText("View as table").click();
  await expect(ie.getByRole("table")).toContainText("₦650,000.00");
  await expect(page.locator(".recharts-surface").first()).toBeVisible();
  // Transfers and savings are not spending: no transfer or savings slice in the breakdowns.
  await expect(cats.getByText("Savings", { exact: true })).toHaveCount(0);
  await expect(pm.getByText("₦20,000.00")).toHaveCount(0);
});

test("period selector, custom range and account filter", async ({ page }) => {
  await signIn(page, email, password);
  await page.goto("/home?period=month");
  await page.getByLabel("Period").selectOption("year");
  await expect(page).toHaveURL(/period=year/);
  // Previous month is in this year unless this month is January.
  const yearIncome = tm === 1 ? "₦650,000.00" : "₦1,250,000.00";
  await expect(page.getByTestId("stat-income")).toContainText(yearIncome);

  await page.getByLabel("Period").selectOption("custom");
  await page.getByLabel("From").fill(prev);
  await page.getByLabel("To").fill(prev);
  await page.getByRole("button", { name: "Apply" }).click();
  await expect(page).toHaveURL(/period=custom/);
  await expect(page.getByTestId("stat-income")).toContainText("₦600,000.00");
  await expect(page.getByTestId("stat-expenses")).toContainText("₦210,000.00");

  await page.goto("/home?period=month");
  await page.getByLabel("Account", { exact: true }).selectOption({ label: "Cash" });
  await expect(page).toHaveURL(/wallet=/);
  await expect(page.getByTestId("stat-expenses")).toContainText("₦45,000.00");
  await expect(page.getByTestId("stat-income")).toContainText("₦0.00");

  await page.goto("/home?period=day");
  await expect(page.getByTestId("period-label")).toBeVisible();
  await page.goto("/home?period=custom&from=2026-13-01&to=x");
  await expect(page.getByTestId("stat-income")).toContainText("₦650,000.00"); // invalid range falls back to this month
});

test("dashboard updates live when a transaction is added elsewhere", async ({ page, browser }) => {
  await signIn(page, email, password);
  await page.goto("/home?period=month");
  await expect(page.locator("[data-live-status=live]")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId("stat-expenses")).toContainText("₦189,000.00");

  // Another device (separate browser context) records an expense through the app.
  const other = await browser.newContext();
  const phone = await other.newPage();
  await signIn(phone, email, password);
  await phone.goto("/transactions/new");
  await phone.getByLabel("Description").fill("Bolt ride");
  await phone.getByLabel("Paid from").selectOption({ label: "Access Bank (NGN)" });
  await phone.getByLabel("Amount", { exact: true }).fill("11000");
  await phone.getByLabel("Category").selectOption({ label: "Transportation › Ride-hailing" });
  await phone.getByRole("button", { name: "Save transaction" }).click();
  await expect(phone).toHaveURL(/notice=added/);

  // The first device updates without a reload: 189,000 + 11,000.
  await expect(page.getByTestId("stat-expenses")).toContainText("₦200,000.00", { timeout: 15_000 });
  await expect(page.getByText("Bolt ride")).toBeVisible();

  // Deleting on the other device updates it back.
  await phone.getByRole("link", { name: /Bolt ride/ }).click();
  await phone.getByRole("button", { name: "Delete transaction" }).click();
  await expect(page.getByTestId("stat-expenses")).toContainText("₦189,000.00", { timeout: 15_000 });
  await other.close();
});

test("dark mode renders the dashboard", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await signIn(page, email, password);
  await page.goto("/home?period=month");
  await expect(page.getByTestId("stat-income")).toBeVisible();
  const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(bg).not.toBe("rgb(247, 248, 250)");
  await page.screenshot({ path: "test-results/dashboard-dark.png", fullPage: true });
  await page.emulateMedia({ colorScheme: "light" });
  await page.screenshot({ path: "test-results/dashboard-light.png", fullPage: true });
});

test("a new user sees an empty dashboard without errors", async ({ page }) => {
  const e = uniqueEmail("empty");
  await createOnboardedUser(e, password);
  await signIn(page, e, password);
  await page.goto("/home");
  await expect(page.getByText("No transactions in this view yet.")).toBeVisible();
  await expect(page.getByTestId("stat-savings-rate")).toContainText("—");
  await expect(page.getByTestId("stat-available")).toContainText("₦25,000.00");
});
