import { expect, test } from "@playwright/test";
import { admin, createOnboardedUser, signIn, uniqueEmail } from "./helpers";

test.describe.configure({ mode: "serial" });

const password = "Ibadan2026Budget";
const email = uniqueEmail("funke");
let userId = "";
let ws = "";
const C: Record<string, string> = {};
let bank = "";

const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos" }).format(new Date());
const month1 = today.slice(0, 8) + "01";
let n = 0;
const expense = (category: string, amount: number, description: string) => ({
  workspace_id: ws, created_by: userId, kind: "expense", occurred_on: month1, description, from_wallet_id: bank, category_id: C[category],
  original_amount_minor: amount, original_currency: "NGN", from_amount_minor: amount, base_amount_minor: amount, base_currency: "NGN", dedupe_hash: `p5-${n++}`,
});

test.beforeAll(async () => {
  userId = (await createOnboardedUser(email, password)).id; // onboarding sets a ₦400,000 monthly budget
  const a = admin();
  ws = (await a.from("workspaces").select("id").eq("created_by", userId).single()).data!.id;
  const { data: w } = await a.from("wallets").insert([
    { workspace_id: ws, name: "UBA", type: "bank", currency: "NGN", opening_balance_minor: 100_000_000 },
    { workspace_id: ws, name: "Kuda Save", type: "savings", currency: "NGN", opening_balance_minor: 20_000_000 },
  ]).select("id, name");
  bank = w!.find((x) => x.name === "UBA")!.id;
  for (const c of (await a.from("categories").select("id, name").eq("workspace_id", ws)).data!) C[c.name] = c.id;
  const { error } = await a.from("transactions").insert([
    expense("Groceries", 4_500_000, "Shoprite"),
    expense("Eating out", 2_000_000, "Chicken Republic"),
    expense("Fuel", 1_500_000, "Total fuel"),
  ]);
  if (error) throw error;
});

test("onboarding budget appears and a category budget can be added", async ({ page }) => {
  await signIn(page, email, password);
  await page.goto("/budgets");
  const overall = page.getByTestId("budget-Overall");
  // 45,000 + 20,000 + 15,000 = 80,000 of 400,000 = 20%
  await expect(overall).toContainText("₦80,000.00");
  await expect(overall).toContainText("of ₦400,000.00");
  await expect(overall).toContainText("20% used");

  await page.getByLabel("Budget for").selectOption({ label: "Food and groceries" });
  await page.getByLabel("Monthly limit").fill("80000");
  await page.getByRole("button", { name: "Add budget" }).click();
  await expect(page.getByText("Budget added.")).toBeVisible();
  const food = page.getByTestId("budget-Food and groceries");
  // Groceries + eating out roll up: 65,000 of 80,000 = 81% → warning at the default 80%.
  await expect(food).toContainText("₦65,000.00");
  await expect(food).toContainText("81% used");
  await expect(food).toContainText("alert set at 80%");

  await page.getByLabel("Budget for").selectOption({ label: "Food and groceries" });
  await page.getByLabel("Monthly limit").fill("1000");
  await page.getByRole("button", { name: "Add budget" }).click();
  await expect(page.getByText("This category already has a budget. Edit it below.")).toBeVisible();

  await page.getByLabel("Budget for").selectOption({ label: "Transportation" });
  await page.getByLabel("Monthly limit").fill("10,000");
  await page.getByRole("button", { name: "Add budget" }).click();
  await expect(page.getByTestId("budget-Transportation")).toContainText("Over by ₦5,000.00");
});

test("validation: zero and bad amounts are rejected", async ({ page }) => {
  await signIn(page, email, password);
  await page.goto("/budgets");
  await page.getByLabel("Budget for").selectOption({ label: "Shopping" });
  await page.getByLabel("Monthly limit").fill("0");
  await page.getByRole("button", { name: "Add budget" }).click();
  await expect(page.getByText("Budget must be more than zero")).toBeVisible();
  await page.getByLabel("Monthly limit").fill("12.345");
  await page.getByRole("button", { name: "Add budget" }).click();
  await expect(page.getByText("Use at most 2 decimal places")).toBeVisible();
});

test("budget alerts appear on the dashboard once and can be dismissed", async ({ page }) => {
  await signIn(page, email, password);
  await page.goto("/home");
  const alerts = page.getByTestId("alert");
  await expect(alerts.filter({ hasText: "Transportation budget exceeded" })).toBeVisible();
  await expect(alerts.filter({ hasText: "Food and groceries budget at 81%" })).toBeVisible();
  await page.reload();
  await expect(alerts.filter({ hasText: "Transportation budget exceeded" })).toHaveCount(1);
  await page.getByRole("button", { name: "Dismiss: Transportation budget exceeded" }).click();
  await expect(alerts.filter({ hasText: "Transportation budget exceeded" })).toHaveCount(0);
  await page.reload();
  await expect(alerts.filter({ hasText: "Transportation budget exceeded" })).toHaveCount(0);
  const { count } = await admin().from("alerts").select("id", { count: "exact", head: true }).eq("workspace_id", ws).eq("kind", "budget_exceeded");
  expect(count).toBe(1);
});

test("a new expense that crosses a budget raises an alert", async ({ page }) => {
  await signIn(page, email, password);
  await page.goto("/budgets");
  await page.getByLabel("Budget for").selectOption({ label: "Entertainment" });
  await page.getByLabel("Monthly limit").fill("20000");
  await page.getByRole("button", { name: "Add budget" }).click();
  await expect(page.getByTestId("budget-Entertainment")).toContainText("0% used");
  await page.goto("/transactions/new");
  await page.getByLabel("Description").fill("Cinema tickets");
  await page.getByLabel("Paid from").selectOption({ label: "UBA (NGN)" });
  await page.getByLabel("Amount", { exact: true }).fill("25000");
  await page.getByLabel("Category").selectOption({ label: "Entertainment" });
  await page.getByRole("button", { name: "Save transaction" }).click();
  await expect(page).toHaveURL(/notice=added/);
  await page.goto("/home");
  await expect(page.getByTestId("alert").filter({ hasText: "Entertainment budget exceeded" })).toBeVisible();
  await expect(page.getByTestId("alert").filter({ hasText: "₦25,000.00 against a ₦20,000.00 budget" })).toBeVisible();
});

test("editing and removing budgets; budget card on dashboard", async ({ page }) => {
  await signIn(page, email, password);
  await page.goto("/budgets");
  const t = page.getByTestId("budget-Transportation");
  await t.getByRole("button", { name: "Edit" }).click();
  await t.getByLabel("Monthly limit").fill("30000");
  await t.getByRole("button", { name: "Save" }).click();
  await expect(t).toContainText("of ₦30,000.00");
  await expect(t).toContainText("50% used");
  await page.getByRole("button", { name: "Remove Entertainment budget" }).click();
  await expect(page.getByTestId("budget-Entertainment")).toHaveCount(0);
  await page.goto("/home?period=month");
  // 80,000 + 25,000 cinema = 105,000 of 400,000 = 26%
  await expect(page.getByTestId("stat-budget")).toContainText("26%");
});

test("goals: create, contribute, progress and recommended amount", async ({ page }) => {
  await signIn(page, email, password);
  await page.goto("/goals");
  const target = new Date(Date.parse(today + "T00:00:00Z"));
  target.setUTCMonth(target.getUTCMonth() + 10);
  const targetDate = target.toISOString().slice(0, 10);
  const form = page.getByRole("region", { name: "Add a goal" });
  await form.getByLabel("Goal name").fill("Emergency fund");
  await form.getByLabel("Target amount").fill("1,000,000");
  await form.getByLabel("Target date (optional)").fill(targetDate);
  await form.getByLabel("Already saved (optional)").fill("100000");
  await form.getByRole("button", { name: "Add goal" }).click();
  await expect(page.getByText("Added Emergency fund.")).toBeVisible();
  const goal = page.getByTestId("goal-Emergency fund");
  await expect(goal).toContainText("₦100,000.00");
  await expect(goal).toContainText("10%");
  await expect(goal).toContainText("₦900,000.00"); // remaining
  // 900,000 over the months to the target date (10, or 11 when today is not the same day-of-month boundary).
  await expect(goal).toContainText(/₦(90,000\.00|81,818\.19)/);

  await goal.getByRole("button", { name: "Record contribution" }).click();
  await goal.getByLabel("Amount").fill("150000");
  await goal.getByRole("button", { name: "Record" }).click();
  await expect(goal).toContainText("₦250,000.00");
  await expect(goal).toContainText("25%");
  await expect(goal).toContainText("₦750,000.00");

  await goal.getByLabel("Type").selectOption("withdraw");
  await goal.getByLabel("Amount").fill("50000");
  await goal.getByRole("button", { name: "Record" }).click();
  await expect(goal).toContainText("₦200,000.00");
  await expect(goal).toContainText("20%");
});

test("goals tracked by an account follow its balance and complete automatically", async ({ page }) => {
  await signIn(page, email, password);
  await page.goto("/goals");
  const form = page.getByRole("region", { name: "Add a goal" });
  await form.getByLabel("Goal name").fill("Rent 2027");
  await form.getByLabel("Goal type").selectOption("rent");
  await form.getByLabel("Target amount").fill("300000");
  await form.getByLabel("Track with account (optional)").selectOption({ label: "Kuda Save (NGN)" });
  await form.getByRole("button", { name: "Add goal" }).click();
  const goal = page.getByTestId("goal-Rent 2027");
  await expect(goal).toContainText("₦200,000.00"); // Kuda Save opening balance
  await expect(goal).toContainText("67%");
  await expect(goal.getByRole("button", { name: "Record contribution" })).toHaveCount(0);

  // A savings contribution of ₦100,000 into the account completes the goal.
  await page.goto("/transactions/new");
  await page.getByLabel("Type").selectOption("savings_contribution");
  await page.getByLabel("Description").fill("Rent savings");
  await page.getByLabel("From account").selectOption({ label: "UBA (NGN)" });
  await page.getByLabel("Savings account").selectOption({ label: "Kuda Save (NGN)" });
  await page.getByLabel("Amount", { exact: true }).fill("100000");
  await page.getByLabel("Category").selectOption({ label: "Savings" });
  await page.getByRole("button", { name: "Save transaction" }).click();
  await expect(page).toHaveURL(/notice=added/);
  await page.goto("/goals");
  await expect(goal).toContainText("₦300,000.00");
  await expect(goal).toContainText("Achieved");
  await page.goto("/home");
  await expect(page.getByTestId("alert").filter({ hasText: "Goal reached: Rent 2027" })).toBeVisible();
});

test("goal validation and another user's isolation", async ({ page }) => {
  await signIn(page, email, password);
  await page.goto("/goals");
  const form = page.getByRole("region", { name: "Add a goal" });
  await form.getByLabel("Goal name").fill("Japa fund");
  await form.getByLabel("Target amount").fill("500000");
  await form.getByLabel("Target date (optional)").fill("2020-01-01");
  await form.getByRole("button", { name: "Add goal" }).click();
  await expect(form.getByText("Choose a date in the future")).toBeVisible();
  await form.getByLabel("Currency").selectOption("USD");
  await form.getByLabel("Target date (optional)").fill("");
  await form.getByLabel("Track with account (optional)").selectOption({ label: "Kuda Save (NGN)" });
  await form.getByRole("button", { name: "Add goal" }).click();
  await expect(form.getByText("This account is in NGN; the goal is in USD")).toBeVisible();

  const other = uniqueEmail("other5");
  await createOnboardedUser(other, password);
  const ctx = await page.context().browser()!.newContext();
  const p2 = await ctx.newPage();
  await signIn(p2, other, password);
  await p2.goto("/goals");
  await expect(p2.getByTestId("goal-Emergency fund")).toHaveCount(0);
  await expect(p2.getByText("No goals yet. Add your first one.")).toBeVisible();
  await p2.goto("/budgets");
  await expect(p2.getByTestId("budget-Food and groceries")).toHaveCount(0);
  await ctx.close();
});
