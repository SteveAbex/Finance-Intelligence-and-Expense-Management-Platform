import { expect, test } from "@playwright/test";
import { admin, anonClient, createOnboardedUser, freshTotp, linkFromEmail, signIn, uniqueEmail } from "./helpers";

test.describe.configure({ mode: "serial" });

const email = uniqueEmail("ada");
const password = "Lagos2026Money";
const newPassword = "Abuja2027Savings";
let totpSecret = "";
let lastCode = "";

test("signed-out visitors cannot reach app pages or data", async ({ page, request }) => {
  await page.goto("/home");
  await expect(page).toHaveURL(/\/sign-in\?next=%2Fhome/);
  for (const path of ["/settings/wallets", "/onboarding", "/settings/privacy"]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/sign-in/);
  }
  const res = await request.get("/api/export", { maxRedirects: 0 });
  expect(res.status()).toBe(307);
  expect(res.headers()["location"]).toContain("/sign-in");
});

test("sign-up validates input and does not reveal existing accounts", async ({ page }) => {
  await page.goto("/sign-up");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByText("Full name is required")).toBeVisible();
  await expect(page.getByText("You must accept the terms")).toBeVisible();
  await page.getByLabel("Full name").fill("Ada Obi");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill("weakpass");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByText("Use at least 10 characters")).toBeVisible();
  await expect(page.getByLabel("Email")).toHaveValue(email);
});

test("register, confirm email and land on onboarding", async ({ page }) => {
  await page.goto("/sign-up");
  await page.getByLabel("Full name").fill("Ada Obi");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/check-email/);

  // Unconfirmed users cannot sign in.
  await signIn(page, email, password);
  await expect(page.getByText("Please confirm your email first")).toBeVisible();

  const link = await linkFromEmail(email, "/auth/confirm");
  expect(link).toContain("token_hash=");
  await page.goto(link);
  await expect(page).toHaveURL(/\/onboarding/);
  await expect(page.getByRole("heading", { name: "About you" })).toBeVisible();
});

test("complete onboarding with accounts, a loan, categories and a goal", async ({ page }) => {
  await signIn(page, email, password);
  await expect(page).toHaveURL(/\/onboarding/);
  // Un-onboarded users are kept on onboarding.
  await page.goto("/home");
  await expect(page).toHaveURL(/\/onboarding/);

  await expect(page.getByLabel("Full name")).toHaveValue("Ada Obi");
  await page.getByLabel("Employment status").selectOption("self_employed");
  await page.getByRole("button", { name: "Continue" }).click();

  await expect(page.getByRole("heading", { name: "Income" })).toBeVisible();
  await page.getByLabel("How often do you receive income?").selectOption("irregular");
  await page.getByLabel("Freelance income").check();
  await page.getByRole("button", { name: "Continue" }).click();

  await expect(page.getByRole("heading", { name: "Accounts and debts" })).toBeVisible();
  await page.locator("#w-bal-0").fill("25,000");
  await page.locator("#w-name-1").fill("GTBank");
  await page.locator("#w-bal-1").fill("480,250.75");
  await page.getByRole("button", { name: "Add a loan or debt" }).click();
  await page.locator("#w-name-2").fill("Car loan");
  await page.locator("#w-bal-2").fill("1,500,000");
  await page.locator("#w-rep-2").fill("125,000");
  await page.locator("#w-rate-2").fill("24");
  await page.getByRole("button", { name: "Continue" }).click();

  await expect(page.getByRole("heading", { name: "Categories" })).toBeVisible();
  await page.getByLabel("Religious contributions").uncheck();
  await page.getByLabel("Add your own category").fill("Generator fuel");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByText("Generator fuel")).toBeVisible();
  await page.getByRole("button", { name: "Continue" }).click();

  await expect(page.getByRole("heading", { name: "Budget and goals" })).toBeVisible();
  await page.getByLabel(/Monthly spending budget/).fill("400,000");
  await page.getByLabel("Savings target (% of income)").fill("20");
  await page.getByRole("button", { name: "Add a goal" }).click();
  await page.locator("#g-name-0").fill("Emergency fund");
  await page.locator("#g-target-0").fill("1,950,000");
  await page.locator("#g-date-0").fill("2027-12-31");
  await page.getByRole("button", { name: "Continue" }).click();

  await expect(page.getByRole("heading", { name: "Notifications and privacy" })).toBeVisible();
  await page.getByLabel(/Anonymous statistics/).check();
  await page.getByRole("button", { name: "Finish setup" }).click();

  await expect(page).toHaveURL(/\/home\?notice=welcome/);
  await expect(page.getByText("Your account is set up.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Hello, Ada" })).toBeVisible();
  await expect(page.getByText("₦480,250.75").first()).toBeVisible();
  // The loan appears in the account list and as total debt on the dashboard.
  await expect(page.getByTestId("stat-debt")).toContainText("₦1,500,000.00");
  await expect(page.getByRole("region", { name: "Accounts" }).getByText("₦1,500,000.00")).toBeVisible();
  await expect(page.getByText("₦1,950,000.00")).toBeVisible();

  // Onboarding cannot be submitted twice.
  await page.goto("/onboarding");
  await expect(page).toHaveURL(/\/home/);
});

test("onboarding data was stored exactly, in minor units", async () => {
  const a = admin();
  const { data: users } = await a.auth.admin.listUsers({ perPage: 200 });
  const user = users.users.find((u) => u.email === email)!;
  const { data: profile } = await a.from("profiles").select("*").eq("user_id", user.id).single();
  expect(profile).toMatchObject({ full_name: "Ada Obi", base_currency: "NGN", income_frequency: "irregular", employment_status: "self_employed", monthly_budget_minor: 40000000 });
  expect(profile!.income_sources.sort()).toEqual(["freelance", "salary"]);
  const { data: ws } = await a.from("workspaces").select("id").eq("created_by", user.id).single();
  const { data: wallets } = await a.from("wallets").select("name, type, opening_balance_minor, monthly_repayment_minor, interest_rate_pct").eq("workspace_id", ws!.id).order("created_at");
  expect(wallets).toEqual([
    { name: "Cash", type: "cash", opening_balance_minor: 2500000, monthly_repayment_minor: null, interest_rate_pct: null },
    { name: "GTBank", type: "bank", opening_balance_minor: 48025075, monthly_repayment_minor: null, interest_rate_pct: null },
    { name: "Car loan", type: "loan", opening_balance_minor: 150000000, monthly_repayment_minor: 12500000, interest_rate_pct: 24 },
  ]);
  const { data: religious } = await a.from("categories").select("archived_at").eq("workspace_id", ws!.id).eq("name", "Religious contributions").single();
  expect(religious!.archived_at).not.toBeNull();
  const { count } = await a.from("categories").select("*", { count: "exact", head: true }).eq("workspace_id", ws!.id).eq("name", "Generator fuel");
  expect(count).toBe(1);
  const { data: consents } = await a.from("current_consents").select("purpose, granted").eq("user_id", user.id);
  const map = Object.fromEntries(consents!.map((c) => [c.purpose, c.granted]));
  expect(map).toMatchObject({ terms: true, privacy_policy: true, ai_insights: true, aggregate_analytics: true, marketing_email: false });
});

test("manage custom categories and subcategories", async ({ page }) => {
  await signIn(page, email, password);
  await page.goto("/settings/categories");
  await page.locator("#c-name").fill("Side hustle");
  await page.locator("#c-kind").selectOption("income");
  await page.getByRole("button", { name: "Add category" }).click();
  await expect(page.getByText("Added Side hustle.")).toBeVisible();

  await page.locator("#c-name").fill("Diesel");
  await page.locator("#c-kind").selectOption("expense");
  await page.locator("#c-parent").selectOption({ label: "Generator fuel" });
  await page.getByRole("button", { name: "Add category" }).click();
  await expect(page.getByText("Added Diesel.")).toBeVisible();
  await expect(page.getByText("↳ Diesel")).toBeVisible();

  // Duplicate names are rejected.
  await page.locator("#c-name").fill("generator fuel");
  await page.getByRole("button", { name: "Add category" }).click();
  await expect(page.getByText("A category with this name already exists here")).toBeVisible();

  // Rename and archive.
  const row = page.locator("li", { hasText: "Side hustle" }).first();
  await row.getByRole("button", { name: "Edit" }).click();
  await row.getByLabel("Name").fill("Weekend gigs");
  await row.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Weekend gigs")).toBeVisible();
  const renamed = page.locator("li", { hasText: "Weekend gigs" }).first();
  await renamed.getByRole("button", { name: "Archive" }).click();
  await expect(renamed.getByText("Archived")).toBeVisible();
  page.once("dialog", (d) => d.accept());
  await renamed.getByRole("button", { name: "Delete" }).click();
  await expect(page.getByText("Weekend gigs")).toHaveCount(0);
});

test("manage accounts: add, edit, archive, delete", async ({ page }) => {
  await signIn(page, email, password);
  await page.goto("/settings/wallets");
  await page.locator("#w-new-name").fill("Opay");
  await page.locator("#w-new-type").selectOption("digital_wallet");
  await page.locator("#w-new-bal").fill("12,000.50");
  await page.getByRole("button", { name: "Add account" }).click();
  await expect(page.getByText("Added Opay.")).toBeVisible();
  await expect(page.getByText("₦12,000.50")).toBeVisible();

  await page.locator("#w-new-name").fill("Bad");
  await page.locator("#w-new-bal").fill("10.555");
  await page.getByRole("button", { name: "Add account" }).click();
  await expect(page.getByText("Use at most 2 decimal places")).toBeVisible();

  const row = page.locator("li", { hasText: "Opay" }).first();
  await row.getByRole("button", { name: "Edit" }).click();
  await row.getByLabel("Opening balance").fill("15000");
  await row.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("₦15,000.00")).toBeVisible();
  // Edit can be reopened after a save.
  await row.getByRole("button", { name: "Edit" }).click();
  await expect(row.getByRole("button", { name: "Save changes" })).toBeVisible();
  await row.getByRole("button", { name: "Close" }).click();

  await row.getByRole("button", { name: "Archive" }).click();
  await expect(row.getByText("Archived")).toBeVisible();
  page.once("dialog", (d) => d.accept());
  await row.getByRole("button", { name: "Delete" }).click();
  await expect(page.getByText("Opay")).toHaveCount(0);
});

test("profile changes persist and dark mode applies", async ({ page }) => {
  await signIn(page, email, password);
  await page.goto("/settings/profile");
  await page.getByLabel("Financial year starts in").selectOption("4");
  await page.getByLabel("Appearance").selectOption("dark");
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByText("Profile saved.")).toBeVisible();
  await page.reload();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await expect(page.getByLabel("Financial year starts in")).toHaveValue("4");
});

test("notification preferences save", async ({ page }) => {
  await signIn(page, email, password);
  await page.goto("/settings/notifications");
  const daily = page.locator("fieldset", { hasText: "Daily spending summary" });
  await daily.getByRole("checkbox").first().check();
  await daily.getByLabel("Daily spending summary time").fill("21:30");
  await page.getByRole("button", { name: "Save notification settings" }).click();
  await expect(page.getByText("Notification settings saved.")).toBeVisible();
  await page.reload();
  await expect(page.locator("fieldset", { hasText: "Daily spending summary" }).getByRole("checkbox").first()).toBeChecked();
  await expect(page.getByLabel("Daily spending summary time")).toHaveValue("21:30");
});

test("turn on MFA, then sign-in requires a code", async ({ page }) => {
  await signIn(page, email, password);
  await page.goto("/settings/security");
  await page.getByRole("button", { name: "Set up two-step verification" }).click();
  totpSecret = (await page.getByTestId("totp-secret").textContent())!.trim();
  expect(totpSecret.length).toBeGreaterThanOrEqual(16);
  await page.getByLabel("6-digit code").fill("000000");
  await page.getByRole("button", { name: "Verify and turn on" }).click();
  await expect(page.getByText("That code is not valid")).toBeVisible();
  lastCode = await freshTotp(totpSecret);
  await page.getByLabel("6-digit code").fill(lastCode);
  await page.getByRole("button", { name: "Verify and turn on" }).click();
  await expect(page.getByText("Two-step verification is now on.")).toBeVisible();

  await page.getByRole("button", { name: "Sign out" }).first().click();
  await expect(page).toHaveURL(/\/sign-in\?notice=signed-out/);

  await signIn(page, email, password);
  await expect(page).toHaveURL(/\/mfa/);
  // Bypassing the MFA page is not possible.
  await page.goto("/settings/wallets");
  await expect(page).toHaveURL(/\/mfa/);
  await page.getByLabel("6-digit code").fill("123456");
  await page.getByRole("button", { name: "Verify" }).click();
  await expect(page.getByText("That code is not valid")).toBeVisible();
  lastCode = await freshTotp(totpSecret, lastCode);
  await page.getByLabel("6-digit code").fill(lastCode);
  await page.getByRole("button", { name: "Verify" }).click();
  await expect(page).toHaveURL(/\/settings\/wallets/);
});

test("an aal1 session cannot read financial data through the API even with a valid token", async () => {
  const client = anonClient();
  await client.auth.signInWithPassword({ email, password });
  const { data, error } = await client.from("wallets").select("id");
  expect(error).toBeNull();
  expect(data).toEqual([]);
  const { data: profile } = await client.from("profiles").select("user_id");
  expect(profile).toEqual([]);
});

test("forgot password resets via email link", async ({ page }) => {
  await page.goto("/forgot-password");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Send reset link" }).click();
  await expect(page).toHaveURL(/\/check-email\?reason=reset/);
  const link = await linkFromEmail(email, "type=recovery", "Reset your password");
  await page.goto(link);
  // MFA users must verify before the reset page.
  await expect(page).toHaveURL(/\/mfa/);
  lastCode = await freshTotp(totpSecret, lastCode);
  await page.getByLabel("6-digit code").fill(lastCode);
  await page.getByRole("button", { name: "Verify" }).click();
  await expect(page).toHaveURL(/\/reset-password/);
  await page.getByLabel("New password", { exact: true }).fill(newPassword);
  await page.getByLabel("Confirm new password").fill("Different2027X");
  await page.getByRole("button", { name: "Update password" }).click();
  await expect(page.getByText("Passwords do not match")).toBeVisible();
  await page.getByLabel("New password", { exact: true }).fill(newPassword);
  await page.getByLabel("Confirm new password").fill(newPassword);
  await page.getByRole("button", { name: "Update password" }).click();
  await expect(page).toHaveURL(/\/home\?notice=password-updated/);

  await page.getByRole("button", { name: "Sign out" }).click();
  // Sign-out first clears this device's offline data, then posts the form.
  await expect(page.getByText("You have been signed out.")).toBeVisible();
  await signIn(page, email, password);
  await expect(page.getByText("Email or password is incorrect.")).toBeVisible();
});

test("user B cannot see or change user A's data", async () => {
  const bEmail = uniqueEmail("bola");
  const b = await createOnboardedUser(bEmail, "Bola2026Secure!");
  const a = admin();
  const { data: users } = await a.auth.admin.listUsers({ perPage: 200 });
  const userA = users.users.find((u) => u.email === email)!;
  const { data: wsA } = await a.from("workspaces").select("id").eq("created_by", userA.id).single();
  const { data: walletA } = await a.from("wallets").select("id").eq("workspace_id", wsA!.id).limit(1).single();

  const { data: seen } = await b.client.from("wallets").select("id, workspace_id");
  expect(seen!.every((w) => w.workspace_id !== wsA!.id)).toBe(true);
  const { data: updated } = await b.client.from("wallets").update({ name: "pwned" }).eq("id", walletA!.id).select("id");
  expect(updated).toEqual([]);
  const { error: insertError } = await b.client.from("wallets").insert({ workspace_id: wsA!.id, name: "x", type: "cash", currency: "NGN" });
  expect(insertError?.code).toBe("42501");
  const { data: profiles } = await b.client.from("profiles").select("user_id");
  expect(profiles!.map((p) => p.user_id)).toEqual([b.id]);
  const { error: staffError } = await b.client.from("staff_roles").select("*");
  expect(staffError).not.toBeNull();
  await a.auth.admin.deleteUser(b.id);
});

test("export contains only the signed-in user's data, then delete the account", async ({ page }) => {
  await signIn(page, email, newPassword);
  lastCode = await freshTotp(totpSecret, lastCode);
  await page.getByLabel("6-digit code").fill(lastCode);
  await page.getByRole("button", { name: "Verify" }).click();
  await expect(page).toHaveURL(/\/home/);

  const res = await page.request.get("/api/export");
  expect(res.status()).toBe(200);
  expect(res.headers()["content-disposition"]).toContain("attachment");
  const data = await res.json();
  expect(data.email).toBe(email);
  expect(data.wallets.map((w: { name: string }) => w.name).sort()).toEqual(["Car loan", "Cash", "GTBank"]);
  expect(data.workspaces).toHaveLength(1);
  expect(data.activity.some((e: { action: string }) => e.action === "auth.mfa_enrolled")).toBe(true);

  await page.goto("/settings/privacy");
  await page.getByLabel(/Type .* to confirm/).fill("wrong@example.com");
  await page.getByLabel("Password").fill(newPassword);
  await page.getByRole("button", { name: "Delete my account and data" }).click();
  await expect(page.getByText("Type your email exactly to confirm")).toBeVisible();
  await page.getByLabel(/Type .* to confirm/).fill(email);
  await page.getByLabel("Password").fill(newPassword);
  await page.getByRole("button", { name: "Delete my account and data" }).click();
  await expect(page).toHaveURL(/\/sign-in\?notice=account-deleted/);

  await signIn(page, email, newPassword);
  await expect(page.getByText("Email or password is incorrect.")).toBeVisible();
  const a = admin();
  const { data: users } = await a.auth.admin.listUsers({ perPage: 200 });
  expect(users.users.find((u) => u.email === email)).toBeUndefined();
});
