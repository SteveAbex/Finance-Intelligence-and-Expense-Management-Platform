import { createClient } from "@supabase/supabase-js";
import { generateSync } from "otplib";
import type { Page } from "@playwright/test";

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set. Copy .env.example to .env.local and run \`supabase status\`.`);
  return value;
}

export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "http://127.0.0.1:54321";
export const PUBLISHABLE = requireEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");
export const SECRET = requireEnv("SUPABASE_SECRET_KEY");
export const MAILPIT = process.env.MAILPIT_URL ?? "http://127.0.0.1:54324";

export const admin = () => createClient(SUPABASE_URL, SECRET, { auth: { persistSession: false } });
export const anonClient = () => createClient(SUPABASE_URL, PUBLISHABLE, { auth: { persistSession: false } });

export function uniqueEmail(tag: string) {
  return `${tag}.${Date.now()}.${Math.floor(Math.random() * 1e6)}@example.com`;
}

/** Waits for an email to arrive in the local Mailpit inbox and returns the first link matching `pathPart`. */
export async function linkFromEmail(to: string, pathPart: string, subject?: string): Promise<string> {
  for (let i = 0; i < 40; i++) {
    const res = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${to}"${subject ? ` subject:"${subject}"` : ""}`)}`);
    const body = (await res.json()) as { messages?: { ID: string }[] };
    const id = body.messages?.[0]?.ID;
    if (id) {
      const msg = (await (await fetch(`${MAILPIT}/api/v1/message/${id}`)).json()) as { HTML: string };
      const hrefs = [...msg.HTML.matchAll(/href="([^"]+)"/g)].map((m) => m[1].replace(/&amp;/g, "&"));
      const link = hrefs.find((h) => h.includes(pathPart));
      if (link) return link;
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`No email with ${pathPart} for ${to}`);
}

export function totp(secret: string) {
  return generateSync({ secret });
}

/** Avoids reusing a TOTP code within the same 30-second window (servers reject replays). */
export async function freshTotp(secret: string, last?: string) {
  let code = totp(secret);
  while (code === last) {
    await new Promise((r) => setTimeout(r, 1000));
    code = totp(secret);
  }
  return code;
}

/** Creates a confirmed, onboarded user directly (for tests that do not exercise sign-up). */
export async function createOnboardedUser(email: string, password: string) {
  const a = admin();
  const { data, error } = await a.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: "Test User", terms_version: "2026-12" } });
  if (error) throw error;
  const client = anonClient();
  const { error: signInError } = await client.auth.signInWithPassword({ email, password });
  if (signInError) throw signInError;
  const { error: rpcError } = await client.rpc("complete_onboarding", {
    payload: {
      profile: { full_name: "Test User", country_code: "NG", base_currency: "NGN", time_zone: "Africa/Lagos", fy_start_month: 1,
        income_frequency: "monthly", income_sources: ["salary"], employment_status: "employed", report_frequency: "monthly",
        budget_method: "category_limits", monthly_budget_minor: 40000000, savings_target_pct: 20 },
      wallets: [{ name: "Cash", type: "cash", currency: "NGN", opening_balance_minor: 2500000 }],
      goals: [], notifications: [], consents: { ai_insights: true, aggregate_analytics: false, marketing_email: false }, consent_version: "2026-12",
    },
  });
  if (rpcError) throw rpcError;
  return { id: data.user!.id, client };
}

export async function signIn(page: Page, email: string, password: string) {
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  // Wait for the server action to finish: either we leave the sign-in page or an error appears.
  await Promise.race([
    page.waitForURL((u) => !u.pathname.startsWith("/sign-in"), { timeout: 15_000 }),
    page.getByText(/Email or password is incorrect|confirm your email|Too many attempts/).first().waitFor({ timeout: 15_000 }),
  ]).catch(() => undefined);
}

/** All emails Mailpit holds for an address: subject and plain-text body. */
export async function emailsTo(to: string): Promise<{ Subject: string; Text: string }[]> {
  const res = await fetch(`${MAILPIT}/api/v1/search?limit=100&query=${encodeURIComponent(`to:"${to}"`)}`);
  const body = (await res.json()) as { messages?: { ID: string }[] };
  return Promise.all((body.messages ?? []).map(async (m) => (await (await fetch(`${MAILPIT}/api/v1/message/${m.ID}`)).json()) as { Subject: string; Text: string }));
}

/** Runs the scheduled notification job for one user, as Vercel Cron would. */
export async function runCron(userId: string, baseURL = "http://127.0.0.1:3000") {
  const res = await fetch(`${baseURL}/api/cron/notifications?user=${userId}`, { headers: { authorization: `Bearer ${requireEnv("CRON_SECRET")}` } });
  return { status: res.status, body: (await res.json()) as { sent: number; skipped: number; failed: number; inApp: number; errors: number } };
}
