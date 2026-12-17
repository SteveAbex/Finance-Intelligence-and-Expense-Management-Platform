import { expect, test, type Page } from "@playwright/test";
import { admin, createOnboardedUser, signIn, uniqueEmail } from "./helpers";

const password = "Offline2026Entry!";
let email = "";
let userId = "";
let workspaceId = "";

test.beforeAll(async () => {
  email = uniqueEmail("pwa");
  userId = (await createOnboardedUser(email, password)).id;
  const a = admin();
  const { data: ws } = await a.from("workspaces").select("id").eq("created_by", userId).single();
  workspaceId = ws!.id;
  await a.from("wallets").insert({ workspace_id: workspaceId, name: "Domiciliary", type: "bank", currency: "USD", opening_balance_minor: 0 });
});

test.afterAll(async () => {
  if (userId) await admin().auth.admin.deleteUser(userId);
});

/** Raw IndexedDB contents, read the way anyone with access to the browser profile could. */
async function rawIdb(page: Page) {
  return page.evaluate(
    () =>
      new Promise<{ meta: string[]; queue: { key: string; iv: number[]; bytes: number[] }[] }>((resolve, reject) => {
        const r = indexedDB.open("finance-offline");
        r.onerror = () => reject(r.error);
        r.onsuccess = () => {
          const db = r.result;
          if (!db.objectStoreNames.contains("queue")) return resolve({ meta: [], queue: [] });
          const tx = db.transaction(["meta", "queue"]);
          const metaKeys = tx.objectStore("meta").getAllKeys();
          const qKeys = tx.objectStore("queue").getAllKeys();
          const qVals = tx.objectStore("queue").getAll();
          tx.oncomplete = () => {
            db.close();
            resolve({
              meta: metaKeys.result.map(String),
              queue: qKeys.result.map((k, i) => {
                const v = qVals.result[i] as { iv: Uint8Array; data: ArrayBuffer };
                return { key: String(k), iv: [...v.iv], bytes: [...new Uint8Array(v.data)] };
              }),
            });
          };
        };
      }),
  );
}

async function offlineReady(page: Page) {
  await expect.poll(async () => (await rawIdb(page)).meta.includes("reference"), { timeout: 15_000 }).toBe(true);
  await expect
    .poll(() => page.evaluate(async () => !!(await caches.match("/offline")) && !!navigator.serviceWorker.controller), { timeout: 15_000 })
    .toBe(true);
}

test("the app is installable: manifest, icons and service worker", async ({ page, request }) => {
  const res = await request.get("/manifest.webmanifest");
  expect(res.ok()).toBe(true);
  const m = await res.json();
  expect(m).toMatchObject({ name: "Finance Intelligence", start_url: "/home", display: "standalone" });
  const sizes = m.icons.map((i: { sizes: string }) => i.sizes);
  expect(sizes).toEqual(expect.arrayContaining(["192x192", "512x512"]));
  expect(m.icons.some((i: { purpose?: string }) => i.purpose === "maskable")).toBe(true);
  for (const icon of m.icons) expect((await request.get(icon.src)).ok()).toBe(true);
  expect((await request.get("/apple-icon.png")).ok()).toBe(true);

  await page.goto("/");
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute("href", "/manifest.webmanifest");
  await expect.poll(() => page.evaluate(async () => (await navigator.serviceWorker.getRegistration("/"))?.active?.state), { timeout: 15_000 }).toBe("activated");
  // The service worker caches only the public offline page and static files, never personal pages or API responses.
  await expect.poll(() => page.evaluate(async () => !!(await caches.match("/offline"))), { timeout: 15_000 }).toBe(true);
  const sw = await (await request.get("/sw.js")).text();
  expect(sw).not.toMatch(/caches?\.(put|add)\([^)]*\/(api|home|transactions)/);
});

test("offline page works signed out without exposing anything", async ({ page }) => {
  await page.goto("/offline");
  await expect(page.getByRole("heading", { name: /Offline entry|You are offline/ })).toBeVisible();
  await expect(page.getByText("Offline entry becomes available on this device after you sign in once while online.")).toBeVisible();
});

test("transactions recorded offline are encrypted on the device and saved once when back online", async ({ page, context }) => {
  await signIn(page, email, password);
  await page.goto("/home");
  await offlineReady(page);

  await context.setOffline(true);
  // Any page that cannot load falls back to the offline page.
  await page.goto("/transactions").catch(() => undefined);
  await expect(page.getByRole("heading", { name: "You are offline" })).toBeVisible({ timeout: 10_000 });

  const form = page.getByRole("form", { name: "Offline transaction" });
  await form.getByLabel("Description").fill("Suya at Wuse market");
  await form.getByLabel(/^Amount/).fill("4,500");
  await form.getByLabel("Category").selectOption({ index: 1 });
  await form.getByRole("button", { name: "Save on this device" }).click();
  await expect(page.getByText(/Saved on this device: Suya at Wuse market/)).toBeVisible();

  // Validation runs offline too.
  await form.getByRole("button", { name: "Save on this device" }).click();
  await expect(page.getByText("Add a short description")).toBeVisible();

  await form.getByLabel("Type").selectOption("transfer");
  await form.getByLabel("Description").fill("Dollar savings top-up");
  await form.getByLabel(/^Amount/).fill("80,000");
  await form.getByLabel("To account").selectOption({ label: "Domiciliary (USD)" });
  await form.getByLabel("Amount received (USD)").fill("50");
  await form.getByRole("button", { name: "Save on this device" }).click();
  await expect(page.getByRole("heading", { name: "Waiting to be sent (2)" })).toBeVisible();

  // Stored encrypted: the description is not readable in raw browser storage.
  const raw = await rawIdb(page);
  expect(raw.queue).toHaveLength(2);
  for (const q of raw.queue) expect(Buffer.from(q.bytes).toString("latin1")).not.toContain("Suya");
  const copy = raw.queue[0];

  await context.setOffline(false);
  await page.goto("/home");
  await expect(page.getByText("2 transactions recorded offline were saved.")).toBeVisible({ timeout: 15_000 });
  const a = admin();
  const rows = async () =>
    (await a.from("transactions").select("description, kind, original_amount_minor, to_amount_minor, client_mutation_id").eq("workspace_id", workspaceId).not("client_mutation_id", "is", null)).data ?? [];
  await expect.poll(async () => (await rows()).length).toBe(2);
  const saved = await rows();
  expect(saved.find((r) => r.kind === "expense")).toMatchObject({ description: "Suya at Wuse market", original_amount_minor: 450000 });
  expect(saved.find((r) => r.kind === "transfer")).toMatchObject({ original_amount_minor: 8000000, to_amount_minor: 5000 });
  expect((await rawIdb(page)).queue).toHaveLength(0);

  // A retried send of an entry that was already saved (e.g. the reply was lost) does not create a duplicate:
  // put the original encrypted record back on the device and let the app send it again.
  await page.evaluate(
    ({ key, iv, bytes }) =>
      new Promise<void>((resolve, reject) => {
        const r = indexedDB.open("finance-offline");
        r.onsuccess = () => {
          const db = r.result;
          const tx = db.transaction(["queue"], "readwrite");
          tx.objectStore("queue").put({ iv: new Uint8Array(iv), data: new Uint8Array(bytes).buffer }, key);
          tx.oncomplete = () => (db.close(), resolve());
          tx.onerror = () => reject(tx.error);
        };
      }),
    copy,
  );
  expect((await rawIdb(page)).queue).toHaveLength(1);
  await page.reload();
  await expect.poll(async () => (await rawIdb(page)).queue.length, { timeout: 15_000 }).toBe(0);
  expect(await rows()).toHaveLength(2);
  await expect(page.getByText(/recorded offline were saved|recorded offline was saved/)).toHaveCount(0);
});

test("signing out warns about unsent entries and then wipes the device", async ({ page, context }) => {
  await signIn(page, email, password);
  await page.goto("/home");
  await offlineReady(page);
  await context.setOffline(true);
  await page.goto("/offline").catch(() => undefined);
  const form = page.getByRole("form", { name: "Offline transaction" });
  await form.getByLabel("Description").fill("Generator diesel");
  await form.getByLabel(/^Amount/).fill("25000");
  await form.getByLabel("Category").selectOption({ index: 1 });
  await form.getByRole("button", { name: "Save on this device" }).click();
  await expect(page.getByRole("heading", { name: "Waiting to be sent (1)" })).toBeVisible();

  // Back online, but the automatic send is blocked (server actions fail) so the entry is still waiting.
  await context.route("**/*", (route) => (route.request().headers()["next-action"] ? route.abort() : route.continue()));
  await context.setOffline(false);
  await page.goto("/settings/security");
  await page.getByRole("banner").getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByText("1 offline entry has not been sent yet and will be deleted.")).toBeVisible();
  // The warning must fit small screens.
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
  await page.getByRole("banner").getByRole("button", { name: "Sign out anyway" }).click();
  await expect(page).toHaveURL(/\/sign-in|\/$/);
  const raw = await rawIdb(page);
  expect(raw.meta).toHaveLength(0);
  expect(raw.queue).toHaveLength(0);
});

test("an entry made offline on a phone appears live on another signed-in device", async ({ page, browser }) => {
  await signIn(page, email, password);
  await page.goto("/home?period=month");
  await expect(page.locator("[data-live-status=live]")).toBeVisible({ timeout: 15_000 });

  const phoneCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const phone = await phoneCtx.newPage();
  await signIn(phone, email, password);
  await phone.goto("/home");
  await offlineReady(phone);
  await phoneCtx.setOffline(true);
  await phone.goto("/offline").catch(() => undefined);
  const form = phone.getByRole("form", { name: "Offline transaction" });
  await form.getByLabel("Description").fill("Danfo fare");
  await form.getByLabel(/^Amount/).fill("700");
  await form.getByRole("button", { name: "Save on this device" }).click();
  await expect(form.getByText("Choose a category")).toBeVisible();
  await form.getByLabel("Category").selectOption({ index: 1 });
  await form.getByRole("button", { name: "Save on this device" }).click();
  await expect(page.getByText("Danfo fare")).toHaveCount(0);

  await phoneCtx.setOffline(false);
  await phone.getByRole("link", { name: "Open the app" }).click();
  await expect(phone.getByText("1 transaction recorded offline was saved.")).toBeVisible({ timeout: 15_000 });
  // The desktop updates without a reload.
  await expect(page.getByText("Danfo fare")).toBeVisible({ timeout: 15_000 });
  await phoneCtx.close();
});
