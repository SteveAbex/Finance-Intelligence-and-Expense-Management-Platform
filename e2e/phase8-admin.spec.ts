import { expect, test, type Page } from "@playwright/test";
import { admin, anonClient, createOnboardedUser, freshTotp, signIn, totp, uniqueEmail } from "./helpers";

test.describe.configure({ mode: "serial" });
test.setTimeout(120_000);

const password = "Abuja2026AdminTest";
const COHORT_PREFIX = "p8cohort";
const today = new Date().toISOString().slice(0, 10);
const prevMonthStart = (() => { const d = new Date(today.slice(0, 8) + "01T00:00:00Z"); d.setUTCMonth(d.getUTCMonth() - 1); return d.toISOString().slice(0, 10); })();
const prevMonthEnd = (() => { const d = new Date(prevMonthStart + "T00:00:00Z"); d.setUTCMonth(d.getUTCMonth() + 1); d.setUTCDate(0); return d.toISOString().slice(0, 10); })();
const day = (dd: number) => prevMonthStart.slice(0, 8) + String(dd).padStart(2, "0");
const period = `from=${prevMonthStart}&to=${prevMonthEnd}`;

type Staff = { email: string; id: string; secret: string; last?: string };
const staff: Record<"platform" | "advisor" | "super" | "nomfa", Staff> = {} as never;
const regular = { email: "", id: "" };
const adviseeName = `Amaka Obi ${Math.random().toString(36).slice(2, 7)}`;
const cohortIds: string[] = [];
/** Set SHOTS=1 to save full-page screenshots for visual review. */
const shot = async (page: Page, name: string) => { if (process.env.SHOTS) await page.screenshot({ path: `test-results/shots/${name}.png`, fullPage: true }); };

async function deleteLeftoverCohort() {
  const a = admin();
  for (let page = 1; ; page++) {
    const { data } = await a.auth.admin.listUsers({ page, perPage: 1000 });
    for (const u of data.users) if (u.email?.startsWith(COHORT_PREFIX)) await a.auth.admin.deleteUser(u.id);
    if (data.users.length < 1000) break;
  }
}

/** A user with a staff role and (unless told otherwise) a verified authenticator app. */
async function createStaff(tag: string, role: string, mfa = true): Promise<Staff> {
  const email = uniqueEmail(tag);
  const { id } = await createOnboardedUser(email, password);
  await admin().from("staff_roles").insert({ user_id: id, role });
  if (!mfa) return { email, id, secret: "" };
  const client = anonClient();
  await client.auth.signInWithPassword({ email, password });
  const { data, error } = await client.auth.mfa.enroll({ factorType: "totp" });
  if (error) throw error;
  const code = totp(data.totp.secret);
  const { error: verr } = await client.auth.mfa.challengeAndVerify({ factorId: data.id, code });
  if (verr) throw verr;
  return { email, id, secret: data.totp.secret, last: code };
}

async function signInStaff(page: Page, s: Staff) {
  await signIn(page, s.email, password);
  await expect(page).toHaveURL(/\/mfa/);
  s.last = await freshTotp(s.secret, s.last);
  await page.getByLabel("6-digit code").fill(s.last);
  await page.getByRole("button", { name: "Verify" }).click();
  await expect(page).not.toHaveURL(/\/mfa/);
}

test.beforeAll(async () => {
  await deleteLeftoverCohort();
  const a = admin();
  // 24 consenting users in Kenya. Last month: ₦300,000 income, ₦15,000 saved (5% against a 20% target),
  // groceries ₦120,000 (odd-numbered users) or ₦60,000, and a ₦100,000 overall budget → 12 of 24 go over.
  for (let i = 1; i <= 24; i++) {
    const { data, error } = await a.auth.admin.createUser({ email: `${COHORT_PREFIX}${i}-${Date.now()}@example.com`, password, email_confirm: true, user_metadata: { full_name: `Cohort ${i}` } });
    if (error) throw error;
    cohortIds.push(data.user.id);
  }
  await a.from("profiles").update({ onboarded_at: new Date().toISOString(), country_code: "KE", base_currency: "NGN", savings_target_pct: 20, income_frequency: "monthly", employment_status: "employed" }).in("user_id", cohortIds);
  await a.from("consents").insert(cohortIds.map((id) => ({ user_id: id, purpose: "aggregate_analytics", version: "2026-12", granted: true })));
  const { data: wss } = await a.from("workspaces").select("id, created_by").in("created_by", cohortIds);
  const ws = new Map(wss!.map((w) => [w.created_by, w.id]));
  const { data: wallets } = await a.from("wallets").insert(cohortIds.flatMap((id) => [
    { workspace_id: ws.get(id)!, name: "Bank", type: "bank", currency: "NGN" },
    { workspace_id: ws.get(id)!, name: "Savings", type: "savings", currency: "NGN" },
  ])).select("id, workspace_id, type");
  const { data: cats } = await a.from("categories").select("id, workspace_id, name").in("workspace_id", [...ws.values()]).in("name", ["Salary", "Groceries"]);
  const cat = (w: string, n: string) => cats!.find((c) => c.workspace_id === w && c.name === n)!.id;
  const wal = (w: string, t: string) => wallets!.find((x) => x.workspace_id === w && x.type === t)!.id;
  await a.from("budgets").insert(cohortIds.map((id) => ({ workspace_id: ws.get(id)!, category_id: null, amount_minor: 10_000_000 })));
  const rows = cohortIds.flatMap((id, i) => {
    const w = ws.get(id)!;
    const base = { workspace_id: w, created_by: id, original_currency: "NGN", base_currency: "NGN" };
    const groceries = i % 2 === 0 ? 12_000_000 : 6_000_000;
    return [
      { ...base, kind: "income", occurred_on: day(1), description: "Salary", category_id: cat(w, "Salary"), to_wallet_id: wal(w, "bank"), to_amount_minor: 30_000_000, original_amount_minor: 30_000_000, base_amount_minor: 30_000_000, dedupe_hash: `p8i${i}` },
      { ...base, kind: "expense", occurred_on: day(5), description: "Market", category_id: cat(w, "Groceries"), from_wallet_id: wal(w, "bank"), from_amount_minor: groceries, original_amount_minor: groceries, base_amount_minor: groceries, dedupe_hash: `p8e${i}` },
      { ...base, kind: "savings_contribution", occurred_on: day(2), description: "Save", from_wallet_id: wal(w, "bank"), from_amount_minor: 1_500_000, to_wallet_id: wal(w, "savings"), to_amount_minor: 1_500_000, original_amount_minor: 1_500_000, base_amount_minor: 1_500_000, dedupe_hash: `p8s${i}` },
    ];
  });
  const { error: te } = await a.from("transactions").insert(rows);
  if (te) throw te;

  staff.platform = await createStaff("padmin", "platform_admin");
  staff.advisor = await createStaff("advisor", "support_advisor");
  staff.super = await createStaff("super", "super_admin");
  staff.nomfa = await createStaff("nomfa", "platform_admin", false);

  regular.email = uniqueEmail("advisee");
  regular.id = (await createOnboardedUser(regular.email, password)).id;
  await a.from("profiles").update({ full_name: adviseeName }).eq("user_id", regular.id);
  const { data: rw } = await a.from("workspaces").select("id").eq("created_by", regular.id).single();
  const { data: cash } = await a.from("wallets").select("id").eq("workspace_id", rw!.id).eq("name", "Cash").single();
  const { data: c } = await a.from("categories").select("id").eq("workspace_id", rw!.id).eq("name", "Eating out").single();
  await a.from("transactions").insert({ workspace_id: rw!.id, created_by: regular.id, kind: "expense", occurred_on: today, description: "Chicken Republic lunch",
    category_id: c!.id, from_wallet_id: cash!.id, from_amount_minor: 450_000, original_amount_minor: 450_000, original_currency: "NGN", base_amount_minor: 450_000, base_currency: "NGN", dedupe_hash: "p8r1" });
});

test.afterAll(async () => {
  const a = admin();
  for (const id of cohortIds) await a.auth.admin.deleteUser(id);
});

test("ordinary users cannot reach the admin area", async ({ page }) => {
  await signIn(page, regular.email, password);
  await page.goto("/home");
  await expect(page.getByRole("link", { name: "Admin" })).toHaveCount(0);
  for (const path of ["/admin", "/admin/behaviour", "/admin/recommendations", "/admin/advisory", "/admin/staff", "/admin/audit", "/admin/advisory/00000000-0000-4000-8000-000000000000"]) {
    const res = await page.goto(path);
    expect(res?.status(), path).toBe(404);
  }
  // Activity is counted per area (no content).
  await page.goto("/budgets");
  await expect.poll(async () => (await admin().from("user_activity").select("area").eq("user_id", regular.id)).data?.map((r) => r.area).sort()).toEqual(expect.arrayContaining(["budgets", "home"]));
});

test("staff without two-step verification are asked to turn it on", async ({ page }) => {
  await signIn(page, staff.nomfa.email, password);
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/admin\/verify/);
  await expect(page.getByRole("heading", { name: "Two-step verification required" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Admin" })).toHaveCount(0);
  await page.goto("/admin/behaviour");
  await expect(page).toHaveURL(/\/admin\/verify/);
});

test("platform admin sees platform analytics and anonymised patterns, not individuals", async ({ page }) => {
  await signInStaff(page, staff.platform);
  await page.goto("/home");
  await page.getByRole("link", { name: "Admin" }).click();
  await expect(page.getByRole("heading", { name: "Platform analytics" })).toBeVisible();
  const { count } = await admin().from("profiles").select("user_id", { count: "exact", head: true });
  await expect(page.getByTestId("stat-total-users")).toContainText(String(count!.toLocaleString("en-NG")));
  await expect(page.getByTestId("engagement")).toContainText("Not applicable: no paid plans yet");
  await expect(page.getByTestId("notification-delivery")).toContainText("Email");
  await expect(page.getByTestId("feature-use")).toContainText("Budgets");
  await shot(page, "admin-overview");
  await expect(page.getByRole("navigation", { name: "Admin" }).getByRole("link")).toHaveText(["Platform", "Spending patterns", "Recommendations"]);

  await page.goto(`/admin/behaviour?${period}&country=KE`);
  await expect(page.getByTestId("stat-cohort")).toContainText("24");
  // ₦15,000 saved of ₦300,000 = 5%.
  await expect(page.getByTestId("stat-savings")).toContainText("5%");
  await expect(page.getByTestId("budget-challenges").getByRole("row", { name: /Overall budget/ })).toContainText(/24\s*12\s*50%/);
  await shot(page, "admin-behaviour");
  await page.getByText("View as table").first().click();
  await expect(page.getByRole("row", { name: /Food and groceries/ }).first()).toContainText("100%");
  // No individual names or descriptions appear anywhere.
  await expect(page.locator("body")).not.toContainText("Cohort 1");
  await expect(page.locator("body")).not.toContainText("Market");

  await page.goto(`/admin/behaviour?${period}&country=GH`);
  await expect(page.getByText(/Fewer than 20 people who allow anonymous statistics match these filters/)).toBeVisible();

  await page.goto(`/admin/recommendations?${period}&country=KE`);
  const recs = page.getByTestId("platform-recommendation");
  await expect(recs.filter({ hasText: "Many users go over their monthly budget" })).toContainText("50% of 24 users with their overall monthly budget went over it in at least one month of the period.");
  await shot(page, "admin-recommendations");
  await expect(recs.filter({ hasText: "Most users are not reaching their savings targets" })).toContainText("100% of 24 users with a savings target saved less than it in the period (median savings rate 5%).");

  for (const path of ["/admin/advisory", "/admin/staff", "/admin/audit"]) expect((await page.goto(path))?.status(), path).toBe(404);

  // Fits a phone screen.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/admin/behaviour?${period}&country=KE`);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);

  const { data: audit } = await admin().from("audit_log").select("action, details").eq("actor_id", staff.platform.id);
  expect(audit!.map((r) => r.action)).toEqual(expect.arrayContaining(["admin.overview_viewed", "admin.behaviour_viewed"]));
});

test("advisory review: the user shares, an advisor reviews and advises, the user stops it", async ({ page, browser }) => {
  // The user asks for a review.
  await signIn(page, regular.email, password);
  await page.goto("/settings/advisory");
  await page.getByLabel("What would you like help with?").selectOption("savings");
  await page.getByLabel(/Summary report and transactions/).check();
  await page.getByLabel("For how long").selectOption("14");
  await page.getByLabel("Message to the advisor (optional)").fill("I want to save for rent.");
  await page.getByRole("button", { name: "Share my review" }).click();
  await expect(page.getByText("Tick the box to confirm you want to share this.")).toBeVisible();
  await page.getByLabel(/I agree to share this/).check();
  await page.getByRole("button", { name: "Share my review" }).click();
  await expect(page.getByTestId("active-grant")).toContainText("Help with saving");
  await shot(page, "user-advisory");

  // The advisor sees and opens it.
  const ctx = await browser.newContext();
  const adv = await ctx.newPage();
  await signInStaff(adv, staff.advisor);
  await adv.goto("/admin");
  await expect(adv).toHaveURL(/\/admin\/advisory$/);
  const row = adv.getByTestId("advisory-grants").getByRole("row", { name: new RegExp(adviseeName) });
  await expect(row).toContainText("Help with saving");
  await expect(row).toContainText("I want to save for rent.");
  await row.getByRole("link", { name: "Open review" }).click();
  await expect(adv.getByRole("heading", { name: `Financial review: ${adviseeName}` })).toBeVisible();
  for (const t of ["review-summary", "review-challenges", "review-leakages", "review-strategies"]) await expect(adv.getByTestId(t)).toBeVisible();
  await expect(adv.getByTestId("review-transactions")).toContainText("Chicken Republic lunch");
  await expect(adv.getByTestId("review-transactions")).toContainText("₦4,500.00");
  await shot(adv, "admin-review");
  await adv.getByLabel("Recommendations for this person").fill("Move ₦20,000 to savings on payday.");
  await adv.getByRole("button", { name: "Send to the person" }).click();
  await expect(adv.getByText("Note sent. The person will see it in their app.")).toBeVisible();
  for (const path of ["/admin/behaviour", "/admin/staff"]) expect((await adv.goto(path))?.status(), path).toBe(404);

  // The user sees the note and every access.
  await page.reload();
  await expect(page.getByTestId("advisor-notes")).toContainText("Move ₦20,000 to savings on payday.");
  const history = page.getByTestId("advisory-history");
  await expect(history).toContainText("An advisor opened your review");
  await expect(history).toContainText("An advisor viewed your transactions");
  await expect(history).toContainText("An advisor sent you a note");
  await page.getByRole("button", { name: "Stop sharing now" }).click();
  await expect(page.getByText("Sharing stopped. Advisors can no longer open your review.")).toBeVisible();

  // Access ends immediately.
  await adv.goto("/admin/advisory");
  await expect(adv.getByText(adviseeName)).toHaveCount(0);
  const { data: grant } = await admin().from("advisory_grants").select("id").eq("user_id", regular.id).order("granted_at", { ascending: false }).limit(1).single();
  expect((await adv.goto(`/admin/advisory/${grant!.id}`))?.status()).toBe(404);
  await ctx.close();
});

test("super admin manages staff roles and reads the audit log", async ({ page }) => {
  const newcomer = uniqueEmail("newstaff");
  await createOnboardedUser(newcomer, password);
  await signInStaff(page, staff.super);
  await page.goto("/admin/staff");
  await page.getByLabel("Email of an existing account").fill(newcomer);
  await page.getByLabel("Role", { exact: true }).selectOption("support_advisor");
  await page.getByRole("button", { name: "Save role" }).click();
  await expect(page.getByText("Role saved.")).toBeVisible();
  await expect(page.getByTestId("staff-list")).toContainText(newcomer);
  await page.getByLabel("Email of an existing account").fill(staff.super.email);
  await page.getByLabel("Role", { exact: true }).selectOption("none");
  await page.getByRole("button", { name: "Save role" }).click();
  await expect(page.getByText("You cannot change your own role.")).toBeVisible();
  await page.getByLabel("Email of an existing account").fill("nobody-here@example.com");
  await page.getByRole("button", { name: "Save role" }).click();
  await expect(page.getByText("There is no account with that email.")).toBeVisible();

  await page.goto("/admin/audit?type=staff.");
  await expect(page.getByTestId("audit-log")).toContainText("staff.role_granted");
  await expect(page.getByTestId("audit-log")).toContainText('"role":"support_advisor"');
  await page.goto("/admin/audit?type=advisory.");
  await expect(page.getByTestId("audit-log")).toContainText("advisory.report_viewed");
  await expect(page.getByTestId("audit-log")).toContainText("advisory.granted");

  // Super admins also see analytics.
  await page.goto("/admin");
  await expect(page.getByRole("heading", { name: "Platform analytics" })).toBeVisible();
});
