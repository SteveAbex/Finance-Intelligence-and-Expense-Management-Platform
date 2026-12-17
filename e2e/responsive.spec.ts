import { expect, test } from "@playwright/test";
import { admin, createOnboardedUser, signIn, uniqueEmail } from "./helpers";

const password = "Device2026Check!";
let email = "";
let userId = "";

test.beforeAll(async () => {
  email = uniqueEmail("device");
  userId = (await createOnboardedUser(email, password)).id;
});

test.afterAll(async () => {
  if (userId) await admin().auth.admin.deleteUser(userId);
});

async function expectNoHorizontalOverflow(page: import("@playwright/test").Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow, "page should not scroll sideways").toBeLessThanOrEqual(1);
}

test("public pages fit the screen", async ({ page }) => {
  for (const path of ["/", "/sign-in", "/sign-up", "/forgot-password"]) {
    await page.goto(path);
    await expectNoHorizontalOverflow(page);
  }
  await page.goto("/sign-in");
  const button = page.getByRole("button", { name: "Sign in" });
  const box = await button.boundingBox();
  expect(box!.height).toBeGreaterThanOrEqual(44); // touch target
});

test("app pages fit the screen and navigation works", async ({ page }) => {
  await signIn(page, email, password);
  await expect(page).toHaveURL(/\/home/);
  for (const path of ["/home", "/transactions", "/transactions/new", "/transactions/import", "/budgets", "/goals", "/insights", "/reports", "/settings/wallets", "/settings/categories", "/settings/profile", "/settings/notifications", "/settings/security", "/settings/privacy"]) {
    await page.goto(path);
    await expect(page.locator("h1")).toBeVisible();
    await expectNoHorizontalOverflow(page);
  }
  await page.goto("/home");
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Budgets" }).click();
  await expect(page).toHaveURL(/\/budgets/);
  await expect(page.getByRole("heading", { name: "Budgets", level: 1 })).toBeVisible();
});
