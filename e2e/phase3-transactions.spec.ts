import { expect, test, type Page } from "@playwright/test";
import { admin, createOnboardedUser, signIn, uniqueEmail } from "./helpers";

test.describe.configure({ mode: "serial" });

const password = "Lagos2026Money";
const email = uniqueEmail("tolu");
const otherEmail = uniqueEmail("emeka");
let userId = "";
let workspaceId = "";
const wallet: Record<string, string> = {};

async function addTransaction(page: Page, fill: (p: Page) => Promise<void>) {
  await page.goto("/transactions/new");
  await fill(page);
  await page.getByRole("button", { name: "Save transaction" }).click();
}

async function balances() {
  const { data } = await admin().from("wallet_balances").select("wallet_id, balance_minor").eq("workspace_id", workspaceId);
  return new Map((data ?? []).map((b) => [b.wallet_id, Number(b.balance_minor)]));
}

test.beforeAll(async () => {
  const u = await createOnboardedUser(email, password);
  userId = u.id;
  const a = admin();
  const { data: ws } = await a.from("workspaces").select("id").eq("created_by", userId).single();
  workspaceId = ws!.id;
  const { data: cash } = await a.from("wallets").select("id").eq("workspace_id", workspaceId).eq("name", "Cash").single();
  wallet.cash = cash!.id;
  const { data: created, error } = await a.from("wallets").insert([
    { workspace_id: workspaceId, name: "GTBank Salary", type: "bank", currency: "NGN", opening_balance_minor: 50000000, opening_date: "2026-01-01" },
    { workspace_id: workspaceId, name: "PiggyVest", type: "savings", currency: "NGN", opening_balance_minor: 0, opening_date: "2026-01-01" },
    { workspace_id: workspaceId, name: "Dom USD", type: "bank", currency: "USD", opening_balance_minor: 100000, opening_date: "2026-01-01" },
  ]).select("id, name");
  if (error) throw error;
  for (const w of created!) wallet[w.name] = w.id;
  await createOnboardedUser(otherEmail, password);
});

test("signed-out visitors cannot reach transactions, exports or receipts", async ({ page, request }) => {
  await page.goto("/transactions");
  await expect(page).toHaveURL(/\/sign-in/);
  const res = await request.get("/api/transactions/export?format=csv", { maxRedirects: 0 });
  expect([307, 401]).toContain(res.status());
});

test("record an expense and see the balance and list update", async ({ page }) => {
  await signIn(page, email, password);
  await addTransaction(page, async (p) => {
    await p.getByLabel("Type").selectOption("expense");
    await p.getByLabel("Description").fill("Shoprite Lekki groceries");
    await p.getByLabel("Paid from").selectOption({ label: "Cash (NGN)" });
    await p.getByLabel("Amount", { exact: true }).fill("12,500");
    await p.getByLabel("Category").selectOption({ label: "Food and groceries › Groceries" });
    await p.getByLabel("Tags").fill("family, December");
  });
  await expect(page).toHaveURL(/\/transactions\?notice=added/);
  await expect(page.getByText("Shoprite Lekki groceries")).toBeVisible();
  await expect(page.getByText("−₦12,500.00")).toBeVisible();
  expect((await balances()).get(wallet.cash)).toBe(2500000 - 1250000);
  await page.goto("/home");
  await expect(page.getByText("₦12,500.00").first()).toBeVisible();
});

test("validation errors keep what was typed", async ({ page }) => {
  await signIn(page, email, password);
  await page.goto("/transactions/new");
  await page.getByLabel("Description").fill("No amount");
  await page.getByRole("button", { name: "Save transaction" }).click();
  await expect(page.getByText("Enter an amount")).toBeVisible();
  await expect(page.getByLabel("Description")).toHaveValue("No amount");
  await page.getByLabel("Amount", { exact: true }).fill("abc");
  await page.getByRole("button", { name: "Save transaction" }).click();
  await expect(page.getByText("Enter a valid amount")).toBeVisible();
  await page.getByLabel("Amount", { exact: true }).fill("2000");
  await page.getByRole("button", { name: "Save transaction" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Choose a category" })).toBeVisible();
  await expect(page.getByLabel("Amount", { exact: true })).toHaveValue("2000");
});

test("income and savings contribution move money without double counting", async ({ page }) => {
  await signIn(page, email, password);
  await addTransaction(page, async (p) => {
    await p.getByLabel("Type").selectOption("income");
    await p.getByLabel("Description").fill("December salary");
    await p.getByLabel("Paid into").selectOption({ label: "GTBank Salary (NGN)" });
    await p.getByLabel("Amount", { exact: true }).fill("650000");
    await p.getByLabel("Category").selectOption({ label: "Salary" });
  });
  await expect(page).toHaveURL(/notice=added/);
  await addTransaction(page, async (p) => {
    await p.getByLabel("Type").selectOption("savings_contribution");
    await p.getByLabel("Description").fill("Monthly savings");
    await p.getByLabel("From account").selectOption({ label: "GTBank Salary (NGN)" });
    await p.getByLabel("Savings account").selectOption({ label: "PiggyVest (NGN)" });
    await p.getByLabel("Amount", { exact: true }).fill("50000");
    await p.getByLabel("Category").selectOption({ label: "Savings" });
  });
  await expect(page).toHaveURL(/notice=added/);
  const b = await balances();
  expect(b.get(wallet["GTBank Salary"])).toBe(50000000 + 65000000 - 5000000);
  expect(b.get(wallet["PiggyVest"])).toBe(5000000);
  const { data } = await admin().from("transactions").select("kind, base_amount_minor").eq("workspace_id", workspaceId).eq("description", "Monthly savings").single();
  expect(data).toEqual({ kind: "savings_contribution", base_amount_minor: 5000000 });
});

test("possible duplicates need confirmation", async ({ page }) => {
  await signIn(page, email, password);
  const fill = async (p: Page) => {
    await p.getByLabel("Description").fill("Shoprite Lekki groceries");
    await p.getByLabel("Paid from").selectOption({ label: "Cash (NGN)" });
    await p.getByLabel("Amount", { exact: true }).fill("12500");
    await p.getByLabel("Category").selectOption({ label: "Food and groceries › Groceries" });
  };
  await addTransaction(page, fill);
  await expect(page.getByText(/looks the same as a transaction you already recorded/)).toBeVisible();
  await page.getByRole("button", { name: "Save anyway" }).click();
  await expect(page).toHaveURL(/notice=added/);
  const { count } = await admin().from("transactions").select("id", { count: "exact", head: true }).eq("workspace_id", workspaceId).eq("description", "Shoprite Lekki groceries");
  expect(count).toBe(2);
});

test("edit, delete and undo", async ({ page }) => {
  await signIn(page, email, password);
  await page.goto("/transactions?q=December+salary");
  await page.getByRole("link", { name: /December salary/ }).click();
  await expect(page.getByRole("heading", { name: "Edit transaction" })).toBeVisible();
  await expect(page.getByLabel("Amount", { exact: true })).toHaveValue("650000.00");
  await page.getByLabel("Amount", { exact: true }).fill("700000");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page).toHaveURL(/notice=saved/);
  await expect(page.getByText("+₦700,000.00")).toBeVisible();

  await page.getByRole("link", { name: /December salary/ }).click();
  await page.getByRole("button", { name: "Delete transaction" }).click();
  await expect(page.getByText("Transaction deleted.")).toBeVisible();
  await expect(page.getByText("December salary")).toHaveCount(0);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByText("Transaction restored.")).toBeVisible();
  await expect(page.getByText("December salary")).toBeVisible();
});

test("search and filters", async ({ page }) => {
  await signIn(page, email, password);
  await page.goto("/transactions");
  await page.getByLabel("Search").fill("shoprite");
  await page.getByRole("button", { name: "Apply filters" }).click();
  await expect(page.getByText("2 transactions")).toBeVisible();
  await page.goto("/transactions?kind=income");
  await expect(page.getByText("1 transaction", { exact: true })).toBeVisible();
  await expect(page.getByText("December salary")).toBeVisible();
  const { data: tag } = await admin().from("tags").select("id").eq("workspace_id", workspaceId).eq("name", "December").single();
  await page.goto(`/transactions?tag=${tag!.id}`);
  await expect(page.getByText("1 transaction", { exact: true })).toBeVisible();
  // Characters with meaning in filter syntax are harmless.
  const res = await page.goto("/transactions?q=%25%2C%28or%29");
  expect(res?.status()).toBe(200);
  await expect(page.getByText("No transactions found.")).toBeVisible();
});

test("foreign-currency expense uses the rate entered", async ({ page }) => {
  await signIn(page, email, password);
  await addTransaction(page, async (p) => {
    await p.getByLabel("Description").fill("Netflix subscription");
    await p.getByLabel("Paid from").selectOption({ label: "Dom USD (USD)" });
    await expect(p.getByLabel("Currency")).toHaveValue("USD");
    await p.getByLabel("Amount", { exact: true }).fill("15.49");
    await p.getByLabel("Rate: 1 USD = ? NGN").fill("1550");
    await p.getByLabel("Category").selectOption({ label: "Subscriptions" });
  });
  await expect(page).toHaveURL(/notice=added/);
  const { data } = await admin().from("transactions").select("from_amount_minor, base_amount_minor, fx_rate_source").eq("workspace_id", workspaceId).eq("description", "Netflix subscription").single();
  expect(data).toEqual({ from_amount_minor: 1549, base_amount_minor: 2400950, fx_rate_source: "user_override" });
  await expect(page.getByText("₦24,009.50")).toBeVisible();
});

test("recurring transactions are posted when due", async ({ page }) => {
  await signIn(page, email, password);
  const start = new Date();
  start.setUTCMonth(start.getUTCMonth() - 2);
  start.setUTCDate(1);
  const startIso = start.toISOString().slice(0, 10);
  await addTransaction(page, async (p) => {
    await p.getByLabel("Date").fill(startIso);
    await p.getByLabel("Description").fill("Netflix family plan");
    await p.getByLabel("Paid from").selectOption({ label: "GTBank Salary (NGN)" });
    await p.getByLabel("Amount", { exact: true }).fill("7000");
    await p.getByLabel("Category").selectOption({ label: "Subscriptions" });
    await p.getByLabel("Repeat", { exact: true }).selectOption("monthly:1");
  });
  await expect(page).toHaveURL(/notice=added/);
  const { data } = await admin().from("transactions").select("occurred_on, frequency").eq("workspace_id", workspaceId).eq("description", "Netflix family plan").order("occurred_on");
  expect(data!.length).toBe(3);
  expect(data!.every((r) => r.frequency === "recurring")).toBe(true);
  // Reloading does not create more copies.
  await page.goto("/transactions");
  const { count } = await admin().from("transactions").select("id", { count: "exact", head: true }).eq("workspace_id", workspaceId).eq("description", "Netflix family plan");
  expect(count).toBe(3);
  await page.getByRole("link", { name: /Netflix family plan/ }).first().click();
  await page.getByRole("button", { name: "Stop repeating" }).click();
  await expect(page.getByText("This transaction will no longer repeat.")).toBeVisible();
});

const PNG = Buffer.from("89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082", "hex");

test("receipts: upload, open and reject disguised files", async ({ page }) => {
  await signIn(page, email, password);
  await page.goto("/transactions?q=Netflix+subscription");
  await page.getByRole("link", { name: /Netflix subscription/ }).click();
  await page.getByLabel("Add a receipt").setInputFiles({ name: "evil.jpg", mimeType: "image/jpeg", buffer: Buffer.from("<html><script>alert(1)</script></html>") });
  await page.getByRole("button", { name: "Upload" }).click();
  await expect(page.getByText("Receipts must be JPEG, PNG, WebP or PDF files.")).toBeVisible();
  await page.getByLabel("Add a receipt").setInputFiles({ name: "netflix-receipt.png", mimeType: "image/png", buffer: PNG });
  await page.getByRole("button", { name: "Upload" }).click();
  await expect(page.getByText("Receipt added.")).toBeVisible();
  const link = page.getByRole("link", { name: "netflix-receipt.png" });
  await expect(link).toBeVisible();
  const href = await link.getAttribute("href");
  const res = await page.request.get(href!, { maxRedirects: 0 });
  expect(res.status()).toBe(303);
  expect(res.headers()["location"]).toContain("/storage/v1/object/sign/receipts/");
  const file = await page.request.get(res.headers()["location"]);
  expect(Buffer.from(await file.body()).equals(PNG)).toBe(true);
});

test("another user cannot see this user's transactions or receipts", async ({ page }) => {
  const { data: txn } = await admin().from("transactions").select("id").eq("workspace_id", workspaceId).eq("description", "Netflix subscription").single();
  const { data: att } = await admin().from("attachments").select("id").eq("transaction_id", txn!.id).single();
  await signIn(page, otherEmail, password);
  const r1 = await page.goto(`/transactions/${txn!.id}`);
  expect(r1?.status()).toBe(404);
  const r2 = await page.request.get(`/api/receipts/${att!.id}`, { maxRedirects: 0 });
  expect(r2.status()).toBe(404);
  await page.goto("/transactions");
  await expect(page.getByText("No transactions found.")).toBeVisible();
});

const CSV = [
  "GTBank statement,,,,",
  "Trans. Date,Narration,Debit,Credit,Balance",
  "02/12/2026,POS PURCHASE - CHICKEN REPUBLIC,\"4,500.00\",,1",
  "03/12/2026,NIP TRANSFER FROM ADA OBI,,\"20,000.00\",2",
  "04/12/2026,IKEDC PREPAID TOKEN,\"10,000.00\",,3",
  "31/02/2026,BROKEN ROW,100.00,,4",
].join("\n");

test("import a bank statement, skip duplicates on re-import, and undo", async ({ page }) => {
  await signIn(page, email, password);
  await page.goto("/transactions/import");
  await page.getByLabel("Bank statement or spreadsheet").setInputFiles({ name: "gtbank-dec.csv", mimeType: "text/csv", buffer: Buffer.from(CSV) });
  await expect(page.getByText("gtbank-dec.csv: 4 rows found.")).toBeVisible();
  await page.getByLabel("Import into account").selectOption({ label: "GTBank Salary (NGN)" });
  await expect(page.getByLabel("Amounts are")).toHaveValue("split");
  await expect(page.getByText("3 of 4 rows can be imported.", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "Import 3 transactions" }).click();
  await expect(page.getByText("3 transactions imported")).toBeVisible();
  await expect(page.getByText("1 row could not be read")).toBeVisible();

  await page.goto("/transactions/import");
  await page.getByLabel("Bank statement or spreadsheet").setInputFiles({ name: "gtbank-dec.csv", mimeType: "text/csv", buffer: Buffer.from(CSV) });
  await page.getByLabel("Import into account").selectOption({ label: "GTBank Salary (NGN)" });
  await page.getByRole("button", { name: "Import 3 transactions" }).click();
  await expect(page.getByText("0 transactions imported")).toBeVisible();
  await expect(page.getByText("3 already recorded, skipped")).toBeVisible();

  const { data: imported } = await admin().from("transactions").select("kind, base_amount_minor").eq("workspace_id", workspaceId).not("import_batch_id", "is", null).is("deleted_at", null).order("occurred_on");
  expect(imported).toEqual([
    { kind: "expense", base_amount_minor: 450000 },
    { kind: "income", base_amount_minor: 2000000 },
    { kind: "expense", base_amount_minor: 1000000 },
  ]);

  await page.goto("/transactions/import");
  await page.getByLabel("Bank statement or spreadsheet").setInputFiles({ name: "extra.csv", mimeType: "text/csv", buffer: Buffer.from("Date,Description,Amount\n2026-12-05,Bolt ride,-3200\n") });
  await page.getByLabel("Import into account").selectOption({ label: "GTBank Salary (NGN)" });
  await page.getByRole("button", { name: "Import 1 transaction" }).click();
  await expect(page.getByText("1 transaction imported")).toBeVisible();
  await page.getByRole("button", { name: "Undo this import" }).click();
  await expect(page.getByText("Import undone.")).toBeVisible();
  await expect(page.getByText("Bolt ride")).toHaveCount(0);
});

test("import an Excel workbook with dates and numbers in cells", async ({ page }) => {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Statement");
  ws.addRow(["Date", "Description", "Amount", "Category"]);
  ws.addRow([new Date(Date.UTC(2026, 11, 8)), "MTN airtime", -2000, "Airtime"]);
  ws.addRow([new Date(Date.UTC(2026, 11, 9)), "Freelance design job", 85000, "Freelance income"]);
  const buffer = Buffer.from(await wb.xlsx.writeBuffer());
  await signIn(page, email, password);
  await page.goto("/transactions/import");
  await page.getByLabel("Bank statement or spreadsheet").setInputFiles({ name: "december.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer });
  await expect(page.getByText("december.xlsx: 2 rows found.")).toBeVisible();
  await page.getByLabel("Import into account").selectOption({ label: "Cash (NGN)" });
  await page.getByRole("button", { name: "Import 2 transactions" }).click();
  await expect(page.getByText("2 transactions imported")).toBeVisible();
  const { data } = await admin().from("transactions").select("occurred_on, kind, base_amount_minor, category_id, categories:category_id(name)").eq("workspace_id", workspaceId).in("description", ["MTN airtime", "Freelance design job"]).order("occurred_on");
  expect(data?.map((r) => [r.occurred_on, r.kind, r.base_amount_minor, (r.categories as unknown as { name: string }).name])).toEqual([
    ["2026-12-08", "expense", 200000, "Airtime"],
    ["2026-12-09", "income", 8500000, "Freelance income"],
  ]);
});

test("export CSV and Excel with formula injection neutralised", async ({ page }) => {
  const a = admin();
  const { data: cat } = await a.from("categories").select("id").eq("workspace_id", workspaceId).eq("name", "Miscellaneous").single();
  await a.from("transactions").insert({
    workspace_id: workspaceId, kind: "expense", occurred_on: "2026-12-06", description: '=HYPERLINK("http://evil.example","click")',
    from_wallet_id: wallet.cash, category_id: cat!.id, original_amount_minor: 10000, original_currency: "NGN", from_amount_minor: 10000,
    base_amount_minor: 10000, base_currency: "NGN", dedupe_hash: "e2e-formula", created_by: userId,
  });
  await signIn(page, email, password);
  const csv = await page.request.get("/api/transactions/export?format=csv");
  expect(csv.status()).toBe(200);
  expect(csv.headers()["content-type"]).toContain("text/csv");
  const text = await csv.text();
  expect(text.startsWith("\uFEFFDate,Type,Description")).toBe(true);
  expect(text).toContain(`"'=HYPERLINK(""http://evil.example"",""click"")"`);
  expect(text).toContain("Shoprite Lekki groceries");
  expect(text).toContain("12500.00");
  expect(text).not.toContain("Bolt ride");
  const filtered = await (await page.request.get("/api/transactions/export?format=csv&kind=income")).text();
  expect(filtered.trim().split("\r\n").length).toBe(4); // header + salary + imported credit + freelance job

  const xlsx = await page.request.get("/api/transactions/export?format=xlsx");
  expect(xlsx.status()).toBe(200);
  expect(xlsx.headers()["content-type"]).toContain("spreadsheetml");
  const body = await xlsx.body();
  expect(body.subarray(0, 2).toString()).toBe("PK");

  const { data: audit } = await a.from("audit_log").select("action").eq("action", "data.exported").eq("actor_id", userId).limit(1);
  expect(audit?.length).toBe(1);
});
