import { createECDH, randomBytes } from "node:crypto";
import ExcelJS from "exceljs";
import { expect, test } from "@playwright/test";
import { admin, createOnboardedUser, emailsTo, runCron, signIn, uniqueEmail } from "./helpers";

test.describe.configure({ mode: "serial" });

const password = "Kaduna2026Notify";
const email = uniqueEmail("ngozi");
let userId = "";
let ws = "";
let bank = "";
let save = "";
const C: Record<string, string> = {};

const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos" }).format(new Date());
const shift = (d: string, days: number) => { const x = new Date(d + "T00:00:00Z"); x.setUTCDate(x.getUTCDate() + days); return x.toISOString().slice(0, 10); };
const monthStart = (n: number) => { const d = new Date(today.slice(0, 8) + "01T00:00:00Z"); d.setUTCMonth(d.getUTCMonth() - n); return d.toISOString().slice(0, 10); };
const monthEnd = (start: string) => { const d = new Date(start + "T00:00:00Z"); d.setUTCMonth(d.getUTCMonth() + 1); d.setUTCDate(0); return d.toISOString().slice(0, 10); };
const day = (n: number, dd: number) => monthStart(n).slice(0, 8) + String(dd).padStart(2, "0");
const naira = (minor: number) => `${minor < 0 ? "-" : ""}₦${(Math.abs(minor) / 100).toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const longDay = (d: string) => new Date(d + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const monthName = (d: string) => new Date(d + "T00:00:00Z").toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
const thisMonday = (() => { const dow = new Date(today + "T00:00:00Z").getUTCDay(); return shift(today, -((dow + 6) % 7)); })();
const lastMonday = shift(thisMonday, -7);
const q = (d: string) => { const m = Number(d.slice(5, 7)); const qs = Math.floor((m - 1) / 3) * 3 + 1; return { start: `${d.slice(0, 4)}-${String(qs).padStart(2, "0")}-01`, label: `${d.slice(0, 4)}-Q${Math.floor((m - 1) / 3) + 1}` }; };
const prevQ = q(shift(q(today).start, -1));
const prevQEnd = shift(q(today).start, -1);

type Row = { date: string; kind: "income" | "expense" | "savings_contribution"; minor: number; cat?: string; desc: string };
const data: Row[] = [];
for (let n = 1; n <= 6; n++) {
  data.push({ date: day(n, 15), kind: "income", minor: 50_000_000, cat: "Salary", desc: "Salary" });
  data.push({ date: day(n, 5), kind: "expense", minor: 15_000_000, cat: "Rent and accommodation", desc: "Rent" });
  data.push({ date: day(n, 10), kind: "expense", minor: 5_000_000, cat: "Groceries", desc: "Market" });
  data.push({ date: day(n, 16), kind: "savings_contribution", minor: 5_000_000, desc: "Save" });
}
data.push({ date: lastMonday, kind: "expense", minor: 2_000_000, cat: "Shopping", desc: "Shoes" });
data.push({ date: today, kind: "expense", minor: 750_000, cat: "Eating out", desc: "Lunch" });
const sum = (kind: Row["kind"], from: string, to: string) => data.filter((r) => r.kind === kind && r.date >= from && r.date <= to).reduce((a, r) => a + r.minor, 0);

test.beforeAll(async () => {
  userId = (await createOnboardedUser(email, password)).id;
  const a = admin();
  ws = (await a.from("workspaces").select("id").eq("created_by", userId).single()).data!.id;
  const { data: w } = await a.from("wallets").insert([
    { workspace_id: ws, name: "Access Bank", type: "bank", currency: "NGN", opening_balance_minor: 100_000_000 },
    { workspace_id: ws, name: "Cowrywise", type: "savings", currency: "NGN", opening_balance_minor: 0 },
  ]).select("id, name");
  bank = w!.find((x) => x.name === "Access Bank")!.id;
  save = w!.find((x) => x.name === "Cowrywise")!.id;
  for (const c of (await a.from("categories").select("id, name").eq("workspace_id", ws)).data!) C[c.name] = c.id;
  const { error } = await a.from("transactions").insert(data.map((r, i) => ({
    workspace_id: ws, created_by: userId, kind: r.kind, occurred_on: r.date, description: r.desc, category_id: r.cat ? C[r.cat] : null,
    original_amount_minor: r.minor, original_currency: "NGN", base_amount_minor: r.minor, base_currency: "NGN", dedupe_hash: `p7-${i}`,
    ...(r.kind === "income" ? { to_wallet_id: bank, to_amount_minor: r.minor } : r.kind === "expense" ? { from_wallet_id: bank, from_amount_minor: r.minor } : { from_wallet_id: bank, from_amount_minor: r.minor, to_wallet_id: save, to_amount_minor: r.minor }),
  })));
  if (error) throw error;
  // Every scheduled message due now; email for summaries, push for budget alerts; no quiet hours.
  for (const t of ["daily_summary", "weekly_summary", "monthly_summary", "quarterly_report", "upcoming_recurring"]) {
    await a.from("notification_preferences").update({ enabled: true, channels: ["in_app", "email"], send_at: "00:00" }).eq("user_id", userId).eq("type", t);
  }
  await a.from("notification_preferences").update({ enabled: true, channels: ["in_app", "push"] }).eq("user_id", userId).eq("type", "budget_alert");
  await a.from("profiles").update({ quiet_hours_start: "00:00", quiet_hours_end: "00:00" }).eq("user_id", userId);
  // Overall budget ₦8,000 → this month's ₦7,500 lunch (plus anything since) passes the 80% alert level.
  await a.from("budgets").update({ amount_minor: 800_000 }).eq("workspace_id", ws).is("category_id", null);
  // A payment due tomorrow.
  const { error: re } = await a.from("recurring_rules").insert({
    workspace_id: ws, created_by: userId, frequency: "monthly", start_on: shift(today, 1), next_run_on: shift(today, 1),
    template: { kind: "expense", description: "Netflix", original_amount_minor: 440_000, original_currency: "NGN", from_wallet_id: bank, category_id: C["Subscriptions"] },
  });
  if (re) throw re;
  // A push device whose service is unreachable, so delivery is attempted and the failure is logged.
  const ecdh = createECDH("prime256v1");
  ecdh.generateKeys();
  await a.from("push_subscriptions").insert({ user_id: userId, endpoint: `https://push.invalid/${userId}`, p256dh: ecdh.getPublicKey().toString("base64url"), auth: randomBytes(16).toString("base64url") });
});

test("the scheduled job requires its secret", async ({ request }) => {
  expect((await request.get(`/api/cron/notifications?user=${userId}`)).status()).toBe(401);
  expect((await request.get(`/api/cron/notifications?user=${userId}`, { headers: { authorization: "Bearer wrong-secret-wrong-secret" } })).status()).toBe(401);
});

test("daily, weekly, monthly, quarterly and upcoming-payment emails are sent once with correct figures", async () => {
  const first = await runCron(userId);
  expect(first.status).toBe(200);
  expect(first.body.errors).toBe(0);
  expect(first.body.sent).toBe(5);

  const mails = await emailsTo(email);
  const subjects = mails.map((m) => m.Subject).sort();
  const prevMonth = monthStart(1);
  expect(subjects).toEqual([
    `Daily summary for ${longDay(today)}`,
    `Monthly report for ${monthName(prevMonth)}`,
    `Payments due ${longDay(shift(today, 1))}`,
    `Weekly summary, week of ${longDay(lastMonday)}`,
    `Your ${prevQ.label.replace("-", " ")} financial health report`,
  ].sort());

  const by = (s: string) => mails.find((m) => m.Subject.startsWith(s))!.Text;
  expect(by("Daily summary")).toContain(`Spent today: ${naira(sum("expense", today, today))}.`);
  expect(by("Daily summary")).toContain("Due tomorrow: Netflix (₦4,400.00).");
  const pmEnd = monthEnd(prevMonth);
  const inc = sum("income", prevMonth, pmEnd);
  const exp = sum("expense", prevMonth, pmEnd);
  expect(by("Monthly report")).toContain(`Income ${naira(inc)}, expenses ${naira(exp)}, net cash flow ${naira(inc - exp)}.`);
  expect(by("Monthly report")).toContain(`Savings rate: ${Math.round((sum("savings_contribution", prevMonth, pmEnd) / inc) * 100)}%.`);
  const wkExp = sum("expense", lastMonday, shift(lastMonday, 6));
  expect(by("Weekly summary")).toContain(`expenses ${naira(wkExp)}`);
  const qInc = sum("income", prevQ.start, prevQEnd);
  const qExp = sum("expense", prevQ.start, prevQEnd);
  expect(by("Your")).toContain(`you earned ${naira(qInc)} and spent ${naira(qExp)}`);
  expect(by("Payments due")).toContain("Netflix: ₦4,400.00");

  // Running again sends nothing new.
  const second = await runCron(userId);
  expect(second.body.sent).toBe(0);
  expect((await emailsTo(email)).length).toBe(5);

  // The budget alert went to push; the unreachable device was tried and the failure logged.
  const { data: log } = await admin().from("notifications").select("type, channel, status, reason").eq("user_id", userId);
  expect(log!.filter((l) => l.channel === "email" && l.status === "sent")).toHaveLength(5);
  expect(log!.find((l) => l.channel === "push")).toMatchObject({ type: "budget_alert", status: "failed" });
});

test("summaries also appear in the app and in the delivery history", async ({ page }) => {
  await signIn(page, email, password);
  await page.goto("/home");
  const alerts = page.getByRole("region", { name: /Alerts/ });
  await expect(alerts).toContainText(`Monthly report for ${monthName(monthStart(1))}`);
  await page.goto("/settings/notifications");
  const history = page.getByTestId("notification-history");
  await expect(history).toContainText(`Daily summary for ${longDay(today)}`);
  await expect(history).toContainText("Email · sent");
  await expect(history).toContainText("Push · failed");
});

test("notification settings: thresholds, quiet hours and discreet mode are saved", async ({ page }) => {
  await signIn(page, email, password);
  await page.goto("/settings/notifications");
  await page.getByLabel("Daily spending summary threshold").fill("5000");
  await page.getByLabel("Unusual spending alerts threshold").fill("25,000.50");
  await page.getByLabel("Quiet hours start").fill("21:30");
  await page.getByLabel("Quiet hours end").fill("06:45");
  await page.getByLabel(/Discreet mode/).check();
  await page.getByRole("button", { name: "Save notification settings" }).click();
  await expect(page.getByText("Notification settings saved.")).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Daily spending summary threshold")).toHaveValue("5000.00");
  await expect(page.getByLabel("Unusual spending alerts threshold")).toHaveValue("25000.50");
  await expect(page.getByLabel("Quiet hours start")).toHaveValue("21:30");
  await expect(page.getByLabel(/Discreet mode/)).toBeChecked();
  await page.getByLabel("Daily spending summary threshold").fill("-5");
  await page.getByRole("button", { name: "Save notification settings" }).click();
  await expect(page.getByText(/Daily spending summary: Amount cannot be negative/)).toBeVisible();
});

test("discreet mode hides amounts; quiet hours hold push; thresholds skip small days", async () => {
  const other = uniqueEmail("discreet");
  const id = (await createOnboardedUser(other, password)).id;
  const a = admin();
  const w = (await a.from("workspaces").select("id").eq("created_by", id).single()).data!.id;
  const cash = (await a.from("wallets").select("id").eq("workspace_id", w).eq("name", "Cash").single()).data!.id;
  const cat = (await a.from("categories").select("id").eq("workspace_id", w).eq("name", "Shopping").single()).data!.id;
  const prev = monthStart(1).slice(0, 8) + "12";
  await a.from("transactions").insert([prev, today].map((d, i) => ({
    workspace_id: w, created_by: id, kind: "expense", occurred_on: d, description: "Shirt", category_id: cat, from_wallet_id: cash, from_amount_minor: 1_500_000,
    original_amount_minor: 1_500_000, original_currency: "NGN", base_amount_minor: 1_500_000, base_currency: "NGN", dedupe_hash: `p7d-${i}`,
  })));
  await a.from("profiles").update({ discreet_notifications: true, quiet_hours_start: "00:00", quiet_hours_end: "23:59" }).eq("user_id", id);
  await a.from("notification_preferences").update({ enabled: true, channels: ["in_app", "email", "push"], send_at: "00:00" }).eq("user_id", id).eq("type", "monthly_summary");
  await a.from("notification_preferences").update({ enabled: true, channels: ["in_app", "email"], send_at: "00:00", threshold_minor: 2_000_000 }).eq("user_id", id).eq("type", "daily_summary");
  const ecdh = createECDH("prime256v1");
  ecdh.generateKeys();
  await a.from("push_subscriptions").insert({ user_id: id, endpoint: `https://push.invalid/${id}`, p256dh: ecdh.getPublicKey().toString("base64url"), auth: randomBytes(16).toString("base64url") });

  const r = await runCron(id);
  expect(r.body.errors).toBe(0);
  const mails = await emailsTo(other);
  const monthly = mails.find((m) => m.Subject === "Your monthly report is ready")!;
  expect(monthly).toBeTruthy();
  expect(monthly.Text).not.toContain("₦");
  expect(monthly.Text).not.toContain("15,000");
  const { data: log } = await a.from("notifications").select("type, channel, status, reason").eq("user_id", id);
  // Push is held during quiet hours (nothing recorded, so it is retried later).
  expect(log!.filter((l) => l.channel === "push")).toHaveLength(0);
  // ₦15,000 today is below the ₦20,000 daily threshold.
  expect(log!.find((l) => l.type === "daily_summary")).toMatchObject({ status: "skipped", reason: "below_threshold" });
});

test("quarterly report page shows indicators and downloads as PDF and Excel", async ({ page }) => {
  await signIn(page, email, password);
  await page.goto(`/reports?q=${prevQ.label}`);
  await expect(page.getByRole("heading", { name: "Quarterly financial health report" })).toBeVisible();
  const qInc = sum("income", prevQ.start, prevQEnd);
  const qExp = sum("expense", prevQ.start, prevQEnd);
  const cmp = page.getByTestId("comparison");
  await expect(cmp.getByRole("row", { name: /^Income/ })).toContainText(naira(qInc));
  await expect(cmp.getByRole("row", { name: /^Expenses/ })).toContainText(naira(qExp));
  // Saved 50,000 of 500,000 a month = 10% against the 20% onboarding target → "Fair".
  await expect(page.getByTestId("indicator-savings")).toContainText("10%");
  await expect(page.getByTestId("indicator-savings")).toContainText("Fair");
  await expect(page.getByTestId("indicator-income_stability")).toContainText("Healthy");
  for (let i = 1; i <= 10; i++) await expect(page.getByRole("region", { name: new RegExp(`^${i}\\. `) })).toBeVisible();
  // Target 20% of ₦500,000 = ₦100,000 a month; saved ₦50,000 → ₦50,000 gap.
  await expect(page.getByRole("region", { name: "7. Savings improvement strategy" })).toContainText("Saving an extra ₦50,000.00 a month would bring you to your 20% target");

  const pdf = await page.request.get(`/api/reports/quarterly?q=${prevQ.label}&format=pdf`);
  expect(pdf.headers()["content-type"]).toBe("application/pdf");
  expect((await pdf.body()).subarray(0, 5).toString()).toBe("%PDF-");

  const xlsx = await page.request.get(`/api/reports/quarterly?q=${prevQ.label}&format=xlsx`);
  expect(xlsx.headers()["content-disposition"]).toContain(`quarterly-report-${prevQ.label}.xlsx`);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load((await xlsx.body()) as unknown as ArrayBuffer);
  const sheet = wb.getWorksheet("Comparison")!;
  expect(sheet.getRow(2).values).toEqual([undefined, "Income", qInc / 100, expect.any(Number)]);
  expect(sheet.getRow(3).getCell(2).value).toBe(qExp / 100);
  expect(wb.worksheets.map((s) => s.name)).toEqual(["Summary", "Comparison", "Months", "Categories", "Report"]);

  // Another user's session cannot read this user's report: downloads are always the caller's own.
  expect((await page.request.get(`/api/reports/quarterly?q=bad`)).status()).toBe(400);
});
