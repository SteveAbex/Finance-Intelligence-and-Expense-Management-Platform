import { timingSafeEqual } from "node:crypto";
import { logAppError } from "@/lib/ops/errors";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { runNotificationsForUser, type RunResult } from "@/lib/notify/run";
import { createAdminClient } from "@/lib/supabase/admin";
import { fetchDailyRates } from "@/lib/fx/daily";

async function refreshFxRates(admin: ReturnType<typeof createAdminClient>) {
  if (!process.env.FX_API_KEY) return;
  const today = new Date().toISOString().slice(0, 10);
  const { count } = await admin.from("fx_rates").select("rate_date", { count: "exact", head: true }).eq("rate_date", today).eq("source", "openexchangerates");
  if (count) return;
  const { data: currencies } = await admin.from("currencies").select("code");
  const rows = await fetchDailyRates((currencies ?? []).map((c) => c.code));
  if (!rows?.length) return;
  // Rates are decimal strings so no precision is lost (the generated type says number).
  const { error } = await admin.from("fx_rates").upsert(rows.map((r) => ({ ...r, rate: r.rate as unknown as number })), { onConflict: "rate_date,base,quote" });
  if (error) throw new Error(`Could not store exchange rates: ${error.message}`);
}

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function authorised(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 16) return false;
  const given = Buffer.from(req.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/**
 * Scheduled job (every 5 minutes): budget alerts, insights and notification delivery for every onboarded
 * user. Protected by CRON_SECRET (Vercel Cron sends it as a bearer token). `?user=<uuid>` runs one user.
 * The response contains counts only, never financial data.
 */
export async function GET(req: NextRequest) {
  if (!authorised(req)) return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  const admin = createAdminClient();
  const one = req.nextUrl.searchParams.get("user");
  if (one !== null && !z.string().uuid().safeParse(one).success) return NextResponse.json({ error: "Invalid user" }, { status: 400 });

  const started = Date.now();
  const results: RunResult[] = [];
  // Post recurring transactions due up to yesterday (UTC), so no time zone gets one early. Opening the
  // app posts anything due today in the user's own time zone.
  await admin.rpc("run_due_recurring", { as_of: new Date(Date.now() - 86_400_000).toISOString().slice(0, 10) });
  // Data retention (old activity, delivery log, errors and rate-limit windows); cheap when nothing is due.
  if (!one) await admin.rpc("run_retention");
  // Daily exchange rates, once a day (skipped when no FX_API_KEY is set).
  if (!one) await refreshFxRates(admin).catch((e) => logAppError("cron", "/api/cron/notifications#fx", e));

  const ids: string[] = [];
  if (one) ids.push(one);
  else {
    for (let page = 0; ; page++) {
      const { data } = await admin.from("profiles").select("user_id").not("onboarded_at", "is", null).order("user_id").range(page * 1000, page * 1000 + 999);
      ids.push(...(data ?? []).map((p) => p.user_id));
      if (!data || data.length < 1000) break;
    }
  }
  let remaining = 0;
  for (const [i, id] of ids.entries()) {
    if (Date.now() - started > 50_000) {
      remaining = ids.length - i;
      break;
    }
    try {
      results.push(await runNotificationsForUser(admin, id));
    } catch (e) {
      await logAppError("cron", "/api/cron/notifications", e);
      results.push({ userId: id, sent: 0, skipped: 0, failed: 0, inApp: 0, error: "run_failed" });
    }
  }
  const sum = (k: "sent" | "skipped" | "failed" | "inApp") => results.reduce((a, r) => a + r[k], 0);
  return NextResponse.json({
    users: results.length, remaining, sent: sum("sent"), skipped: sum("skipped"), failed: sum("failed"), inApp: sum("inApp"),
    errors: results.filter((r) => r.error).length, ms: Date.now() - started,
  });
}
