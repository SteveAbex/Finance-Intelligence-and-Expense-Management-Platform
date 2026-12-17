import { expect, test } from "@playwright/test";
import { admin, createOnboardedUser, signIn, uniqueEmail } from "./helpers";

test.describe.configure({ mode: "serial" });

const password = "Abeokuta2026Insight";
const email = uniqueEmail("tolu");
let userId = "";
let ws = "";
let bank = "";
const C: Record<string, string> = {};

const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos" }).format(new Date());
const daysAgo = (n: number) => { const d = new Date(today + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); };
/** Day `day` of the month `n` months before this one. */
const monthsAgo = (n: number, day: number) => { const d = new Date(today.slice(0, 8) + "01T00:00:00Z"); d.setUTCMonth(d.getUTCMonth() - n); d.setUTCDate(day); return d.toISOString().slice(0, 10); };

let k = 0;
function row(kind: "income" | "expense", category: string, naira: number, occurred_on: string, description: string) {
  const amt = naira * 100;
  return {
    workspace_id: ws, created_by: userId, kind, occurred_on, description, category_id: C[category], original_amount_minor: amt, original_currency: "NGN",
    base_amount_minor: amt, base_currency: "NGN", dedupe_hash: `p6-${k++}`,
    ...(kind === "income" ? { to_wallet_id: bank, to_amount_minor: amt } : { from_wallet_id: bank, from_amount_minor: amt }),
  };
}

test.beforeAll(async () => {
  userId = (await createOnboardedUser(email, password)).id;
  const a = admin();
  ws = (await a.from("workspaces").select("id").eq("created_by", userId).single()).data!.id;
  bank = (await a.from("wallets").insert({ workspace_id: ws, name: "GTBank", type: "bank", currency: "NGN", opening_balance_minor: 50_000_000 }).select("id").single()).data!.id;
  for (const c of (await a.from("categories").select("id, name").eq("workspace_id", ws)).data!) C[c.name] = c.id;
  const rows = [
    // ₦500,000 salary in each of the last 3 months → monthly income ₦500,000.
    ...[1, 2, 3].map((m) => row("income", "Salary", 500_000, monthsAgo(m, 25), "Salary")),
    // Showmax ₦4,400 on the 1st of this month and the 3 before → asks whether it is still used.
    ...[0, 1, 2, 3].map((m) => row("expense", "Subscriptions", 4_400, monthsAgo(m, 1), "Showmax")),
    // 12 small eating-out purchases of ₦3,000 in the last 12 days → ₦36,000 = 7% of income.
    ...Array.from({ length: 12 }, (_, i) => row("expense", "Eating out", 3_000, daysAgo(i), `Item 7 ${i}`)),
    // 8 earlier entertainment payments around ₦11,000, then ₦40,000 yesterday → unusual.
    ...Array.from({ length: 8 }, (_, i) => row("expense", "Entertainment", 10_000 + (i % 3) * 1_000, monthsAgo(1 + (i % 4), 10 + i), "Cinema")),
    row("expense", "Entertainment", 40_000, daysAgo(1), "Concert tickets"),
    // A ₦200,000 transfer to savings must not count as spending anywhere.
  ];
  const { error } = await a.from("transactions").insert(rows);
  if (error) throw error;
  const save = (await a.from("wallets").insert({ workspace_id: ws, name: "Piggyvest", type: "savings", currency: "NGN", opening_balance_minor: 0 }).select("id").single()).data!.id;
  const { error: e2 } = await a.from("transactions").insert({
    workspace_id: ws, created_by: userId, kind: "savings_contribution", occurred_on: daysAgo(2), description: "Monthly save", from_wallet_id: bank, to_wallet_id: save,
    original_amount_minor: 20_000_000, original_currency: "NGN", from_amount_minor: 20_000_000, to_amount_minor: 20_000_000, base_amount_minor: 20_000_000, base_currency: "NGN", dedupe_hash: "p6-save",
  });
  if (e2) throw e2;
});

test("insights page shows findings grouped by confidence, with all seven parts", async ({ page }) => {
  await signIn(page, email, password);
  await page.goto("/insights");
  await expect(page.getByRole("heading", { name: "Insights", level: 1 })).toBeVisible();

  const small = page.getByTestId("insight-small_frequent_spend");
  await expect(small).toContainText("Eating out: small purchases are adding up");
  await expect(small).toContainText("You made 12 small purchases in Eating out in the last 30 days, averaging ₦3,000.00 each and totalling ₦36,000.00.");
  await expect(small).toContainText("7% of your monthly income");
  await expect(small).toContainText("Halving these purchases would keep about ₦18,000.00 a month.");
  for (const label of ["Why it matters", "Financial impact", "Suggested action", "Practical plan", "Target", "Timeframe"]) await expect(small).toContainText(label);
  await expect(small).toContainText("Confirmed");

  const sub = page.getByTestId("insight-forgotten_subscription");
  await expect(sub).toContainText("Do you still use Showmax?");
  await expect(sub).toContainText("₦4,400.00 every month for 4 months");
  await expect(sub).toContainText("₦52,800.00 a year");
  await expect(sub).toContainText("Needs your confirmation");

  const unusual = page.getByTestId("insight-unusual_transaction");
  await expect(unusual).toContainText("Concert tickets");
  await expect(unusual).toContainText("₦40,000.00");
  await expect(unusual).toContainText("Potential");
  await expect(unusual).not.toContainText(/wasteful/i);

  // Group order: confirmed, then needs confirmation, then potential.
  const headings = await page.getByRole("heading", { level: 2 }).allTextContents();
  expect(headings.slice(0, 3).map((h) => h.replace(/\s*\(\d+\)$/, ""))).toEqual(["Confirmed", "Needs your confirmation", "Potential"]);

  // No AI key in this environment: standard wording, never labelled as AI.
  await expect(page.getByText("Insights use standard wording.")).toBeVisible();
  await expect(page.getByText("Worded by AI")).toHaveCount(0);
  // The savings transfer is not spending: no insight mentions ₦200,000.
  await expect(page.locator("main")).not.toContainText("₦200,000.00");
});

test("dashboard shows the top insights and an unusual-payment alert", async ({ page }) => {
  await signIn(page, email, password);
  await page.goto("/home");
  const top = page.getByRole("region", { name: "Top insights" });
  await expect(top.locator("article")).toHaveCount(3);
  await expect(top.getByRole("link", { name: /See all \d+/ })).toBeVisible();
  await expect(page.getByRole("region", { name: /Alerts/ })).toContainText("Unusual payment: Concert tickets");
});

test("confirming, dismissing and rating insights is remembered", async ({ page }) => {
  await signIn(page, email, password);
  await page.goto("/insights");
  await page.getByTestId("insight-forgotten_subscription").getByRole("button", { name: "I still use this" }).click();
  await expect(page.getByTestId("insight-forgotten_subscription")).toHaveCount(0);

  await page.getByTestId("insight-small_frequent_spend").getByRole("button", { name: "Dismiss" }).click();
  await expect(page.getByTestId("insight-small_frequent_spend")).toHaveCount(0);

  const unusual = page.getByTestId("insight-unusual_transaction");
  await unusual.getByRole("button", { name: "Yes" }).click();
  await expect(unusual).toContainText("Thanks for the feedback.");
  await unusual.getByRole("button", { name: "I'll do this" }).click();
  await expect(unusual).toContainText("You said you are acting on this");

  await page.reload();
  await expect(page.getByTestId("insight-forgotten_subscription")).toHaveCount(0);
  await expect(page.getByTestId("insight-small_frequent_spend")).toHaveCount(0);
  await expect(page.getByTestId("insight-unusual_transaction")).toContainText("Thanks for the feedback.");

  const { data } = await admin().from("insights").select("code, status, feedback").eq("workspace_id", ws);
  const by = Object.fromEntries(data!.map((r) => [r.code, r]));
  expect(by.forgotten_subscription.status).toBe("confirmed_needed");
  expect(by.small_frequent_spend.status).toBe("dismissed");
  expect(by.unusual_transaction).toMatchObject({ status: "acted", feedback: "useful" });
});

test("a new user sees a helpful empty state", async ({ page }) => {
  const other = uniqueEmail("empty");
  await createOnboardedUser(other, password);
  await signIn(page, other, password);
  await page.goto("/insights");
  await expect(page.getByText("Nothing needs your attention right now")).toBeVisible();
  await page.goto("/home");
  await expect(page.getByRole("region", { name: "Top insights" })).toHaveCount(0);
});
