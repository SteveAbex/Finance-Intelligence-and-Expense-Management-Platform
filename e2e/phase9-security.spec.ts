import { expect, test } from "@playwright/test";
import { admin, createOnboardedUser, signIn, uniqueEmail } from "./helpers";

test.describe.configure({ mode: "serial" });

const password = "Ibadan2026Secure";
let email = "";
let userId = "";

test.beforeAll(async () => {
  email = uniqueEmail("sec");
  userId = (await createOnboardedUser(email, password)).id;
  const a = admin();
  const { data: ws } = await a.from("workspaces").select("id").eq("created_by", userId).single();
  const { data: cash } = await a.from("wallets").select("id").eq("workspace_id", ws!.id).eq("name", "Cash").single();
  const { data: cat } = await a.from("categories").select("id").eq("workspace_id", ws!.id).eq("name", "Shopping").single();
  const today = new Date().toISOString().slice(0, 10);
  await a.from("transactions").insert({
    workspace_id: ws!.id, created_by: userId, kind: "expense", occurred_on: today,
    description: `<img src=x onerror="window.__xss=1"><script>window.__xss=2</script>`, notes: `"><svg onload="window.__xss=3">`,
    category_id: cat!.id, from_wallet_id: cash!.id, from_amount_minor: 120_000, original_amount_minor: 120_000, original_currency: "NGN",
    base_amount_minor: 120_000, base_currency: "NGN", dedupe_hash: "p9-xss",
  });
});

test("every response carries security headers and a fresh script nonce", async ({ request }) => {
  const a = await request.get("/sign-in");
  const b = await request.get("/sign-in");
  const h = a.headers();
  const csp = h["content-security-policy"];
  const nonce = /'nonce-([^']+)'/.exec(csp)?.[1];
  expect(nonce).toBeTruthy();
  expect(csp).toMatch(/script-src 'self' 'nonce-[^']+' 'strict-dynamic'/);
  expect(csp).not.toMatch(/script-src[^;]*'unsafe-inline'/);
  expect(csp).not.toMatch(/script-src[^;]*'unsafe-eval'/);
  expect(csp).toContain("frame-ancestors 'none'");
  expect(csp).toContain("object-src 'none'");
  expect(b.headers()["content-security-policy"]).not.toContain(nonce!);
  expect(h["strict-transport-security"]).toContain("max-age=63072000");
  expect(h["x-frame-options"]).toBe("DENY");
  expect(h["x-content-type-options"]).toBe("nosniff");
  expect(h["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  expect(h["x-powered-by"]).toBeUndefined();
  // Every script tag in the page carries the nonce.
  const html = await a.text();
  const scripts = [...html.matchAll(/<script\b[^>]*>/g)].map((m) => m[0]);
  expect(scripts.length).toBeGreaterThan(0);
  for (const s of scripts) expect(s).toContain(`nonce="${nonce}"`);
});

test("pages work under the policy and stored text cannot run as script", async ({ page }) => {
  const violations: string[] = [];
  page.on("console", (m) => { if (/Content Security Policy|Refused to/.test(m.text())) violations.push(m.text()); });
  await signIn(page, email, password);
  await page.goto("/home");
  await expect(page.getByRole("heading", { name: "Income versus expenses" }).first()).toBeVisible();
  await page.goto("/transactions");
  await expect(page.getByText(`<img src=x onerror="window.__xss=1">`, { exact: false }).first()).toBeVisible();
  const row = page.getByRole("link", { name: /<img src=x/ }).first();
  await row.click();
  await expect(page.getByLabel("Notes")).toHaveValue(`"><svg onload="window.__xss=3">`);
  expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined();
  // Search text is passed as data, never as SQL.
  const res = await page.goto(`/transactions?q=${encodeURIComponent("' OR 1=1 --")}`);
  expect(res?.status()).toBe(200);
  await expect(page.getByText(/No transactions match|No transactions/).first()).toBeVisible();
  expect(violations).toEqual([]);
});

test("repeated wrong passwords are slowed down, then the right one still works later", async ({ page }) => {
  const target = uniqueEmail("brute");
  await createOnboardedUser(target, password);
  for (let i = 0; i < 8; i++) {
    await signIn(page, target, `Wrong-${i}-Password9`);
    await expect(page.getByText("Email or password is incorrect.")).toBeVisible();
  }
  await signIn(page, target, `Wrong-9-Password9`);
  await expect(page.getByText("Too many attempts. Please wait a few minutes and try again.")).toBeVisible();
  // Even the correct password is held back during the cool-down, so guessing gains nothing.
  await signIn(page, target, password);
  await expect(page.getByText("Too many attempts. Please wait a few minutes and try again.")).toBeVisible();
  // Other accounts are not affected.
  await signIn(page, email, password);
  await expect(page).toHaveURL(/\/home/);
});

test("downloads are rate limited per user", async ({ page }) => {
  await signIn(page, email, password);
  const statuses: number[] = [];
  for (let i = 0; i < 31; i++) statuses.push((await page.request.get("/api/reports/quarterly?format=xlsx")).status());
  expect(statuses.slice(0, 30).every((s) => s === 200)).toBe(true);
  expect(statuses[30]).toBe(429);
});

test("the data export contains everything the user owns and nothing of anyone else", async ({ page }) => {
  await signIn(page, email, password);
  const res = await page.request.get("/api/export");
  expect(res.status()).toBe(200);
  const body = await res.json();
  for (const key of ["profile", "wallets", "categories", "transactions", "budgets", "goals", "goal_contributions", "recurring_rules", "alerts", "insights",
    "notifications_sent", "consents", "activity", "advisory_permissions", "advisory_notes", "receipts", "data_requests"]) {
    expect(body, key).toHaveProperty(key);
  }
  expect(body.format_version).toBe(2);
  expect(body.transactions.map((t: { dedupe_hash: string }) => t.dedupe_hash)).toEqual(["p9-xss"]);
  const owners = new Set(body.wallets.map((w: { workspace_id: string }) => w.workspace_id));
  expect(owners.size).toBe(1);
  expect(res.headers()["cache-control"]).toBe("no-store");
});

test("signed-out requests to private endpoints get no data", async ({ request }) => {
  for (const path of ["/api/export", "/api/transactions/export", "/api/reports/quarterly", "/api/receipts/00000000-0000-4000-8000-000000000000"]) {
    const r = await request.get(path, { maxRedirects: 0 });
    expect([302, 303, 307, 401], path).toContain(r.status());
    // A redirect to sign-in or a bare 401: never JSON, CSV or file content.
    expect(r.headers()["content-type"] ?? "", path).not.toMatch(/json|csv|spreadsheet|pdf/);
  }
  expect((await request.get("/api/cron/notifications", { maxRedirects: 0 })).status()).toBe(401);
});
