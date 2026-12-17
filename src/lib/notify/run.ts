import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { addMonths, startOfMonth, type SummaryRow } from "@/lib/domain/dashboard";
import { dailyDigest, monthlyDigest, upcomingMessage, weeklyDigest, type DigestInput } from "@/lib/domain/digest";
import { decide, discreet, inQuietHours, localNow, PUSH_DAILY_CAP, renderEmail, scheduledDue, type Message, type NotificationType, type Pref } from "@/lib/domain/notify";
import { addDays } from "@/lib/domain/transactions";
import { loadBudgetStatuses, loadGoals, refreshBudgetAlerts } from "@/lib/ledger/budgets";
import { refreshInsights } from "@/lib/ledger/insights";
import { loadQuarterlyAssessment } from "@/lib/ledger/reports";
import { buildLedgerContext } from "@/lib/ledger/server";
import { formatMinor } from "@/lib/money";
import { appUrl, emailConfigured, PRODUCT_NAME, sendEmail, sendPush } from "./channels";

type Admin = SupabaseClient<Database>;
type Candidate = { type: NotificationType; key: string; label: string; inApp: { kind: string; periodKey: string } | null; build: () => Promise<{ message: Message; empty: boolean; belowThreshold: boolean }> };

const ALERT_TYPE: Record<string, NotificationType> = {
  budget_threshold: "budget_alert", budget_exceeded: "budget_alert", goal_achieved: "budget_alert", goal_behind: "budget_alert", unusual_transaction: "unusual_transaction",
};

export type RunResult = { userId: string; sent: number; skipped: number; failed: number; inApp: number; error?: string };

/**
 * Runs one user's notifications with the service client: refreshes budget alerts and insights, then sends
 * whatever is due on each enabled channel. Duplicate sends are prevented by the notifications table's
 * unique (user, channel, key); in-app copies by the alerts table's unique key.
 */
export async function runNotificationsForUser(admin: Admin, userId: string, nowUtc = new Date()): Promise<RunResult> {
  const result: RunResult = { userId, sent: 0, skipped: 0, failed: 0, inApp: 0 };
  const { data: profile } = await admin.from("profiles").select("*").eq("user_id", userId).maybeSingle();
  if (!profile?.onboarded_at) return result;
  const { data: workspace } = await admin.from("workspaces").select("id, name, base_currency").eq("created_by", userId).eq("kind", "personal").maybeSingle();
  if (!workspace) return result;
  const ctx = await buildLedgerContext(admin, { id: userId }, profile, workspace);
  const base = ctx.currencies.find((c) => c.code === ctx.baseCurrency)!;
  const fmt = (m: number) => formatMinor(m, base);

  await refreshBudgetAlerts(ctx);
  const insights = await refreshInsights(ctx);

  const now = localNow(nowUtc, profile.time_zone || "Africa/Lagos");
  const quiet = inQuietHours(now.time, profile.quiet_hours_start, profile.quiet_hours_end);
  const since = new Date(nowUtc.getTime() - 45 * 86_400_000).toISOString();
  const [{ data: prefsRaw }, { data: subs }, { data: done }, { data: authUser }, { data: recentAlerts }, { data: inAppDone }] = await Promise.all([
    admin.from("notification_preferences").select("type, enabled, channels, send_at, threshold_minor").eq("user_id", userId),
    admin.from("push_subscriptions").select("id, endpoint, p256dh, auth").eq("user_id", userId),
    admin.from("notifications").select("channel, dedupe_key, status, created_at").eq("user_id", userId).gte("created_at", since),
    admin.auth.admin.getUserById(userId),
    admin.from("alerts").select("id, kind, ref_id, title, body, created_at").eq("workspace_id", workspace.id).in("kind", Object.keys(ALERT_TYPE)).gte("created_at", new Date(nowUtc.getTime() - 3 * 86_400_000).toISOString()),
    admin.from("alerts").select("kind, period_key").eq("workspace_id", workspace.id).in("kind", ["daily_summary", "weekly_summary", "monthly_summary", "quarterly_report", "upcoming_recurring"]).gte("created_at", new Date(nowUtc.getTime() - 120 * 86_400_000).toISOString()),
  ]);
  const prefs = new Map((prefsRaw ?? []).map((p) => [p.type, { ...p, threshold_minor: p.threshold_minor === null ? null : Number(p.threshold_minor) } as Pref]));
  const doneKeys = new Set((done ?? []).map((d) => `${d.channel}|${d.dedupe_key}`));
  const inAppKeys = new Set((inAppDone ?? []).map((a) => `${a.kind}|${a.period_key}`));
  let pushSentToday = (done ?? []).filter((d) => d.channel === "push" && d.status === "sent" && localNow(new Date(d.created_at), profile.time_zone || "Africa/Lagos").date === now.date).length;
  const email = authUser?.user?.email_confirmed_at ? authUser.user.email ?? null : null;

  // Shared data for summaries, loaded once and only if a summary is built.
  let digestBase: Promise<Omit<DigestInput, "budget" | "upcoming" | "unusualCount">> | null = null;
  const digestData = () => (digestBase ??= (async () => {
    const from = addMonths(startOfMonth(ctx.today), -2);
    const { data: rows } = await admin.rpc("ledger_summary", { p_workspace: workspace.id, p_from: from, p_to: ctx.today });
    const goals = await loadGoals(ctx);
    const catName = new Map(ctx.categories.map((c) => [c.id, c.name]));
    return {
      rows: (rows ?? []).map((r) => ({ ...r, base_amount_minor: Number(r.base_amount_minor), base_interest_minor: Number(r.base_interest_minor) })) as SummaryRow[],
      wallets: ctx.wallets, categoryName: (id: string) => catName.get(id) ?? "Category", parentOf: new Map(ctx.categories.map((c) => [c.id, c.parent_id])), fmt,
      insights: insights.map((i) => ({ title: i.narrative.title, action: i.narrative.action, impact_minor: i.impact_minor })),
      goals: goals.filter((g) => g.status === "active").map((g) => ({ name: g.name, progressPct: Math.floor(g.progress.progress * 100), remaining: formatMinor(g.progress.remaining, g.cur) })),
    };
  })());
  const overall = async (month: string) => (await loadBudgetStatuses(month, ctx)).statuses.find((s) => s.categoryId === null) ?? null;
  const upcoming = async (date: string) => {
    const { data } = await admin.from("recurring_rules").select("template").eq("workspace_id", workspace.id).is("paused_at", null).eq("next_run_on", date);
    return (data ?? []).map((r) => {
      const t = r.template as { description?: string; original_amount_minor?: number | string; original_currency?: string };
      const cur = ctx.currencies.find((c) => c.code === t.original_currency) ?? base;
      return { description: String(t.description ?? "Payment"), amount: formatMinor(Number(t.original_amount_minor ?? 0), cur), minor: Number(t.original_amount_minor ?? 0) };
    });
  };

  const candidates: Candidate[] = [];
  for (const s of scheduledDue([...prefs.values()], now, profile.fy_start_month ?? 1)) {
    const pref = prefs.get(s.type)!;
    candidates.push({
      type: s.type, key: `${s.type}:${s.periodKey}`, label: s.label, inApp: { kind: s.type, periodKey: s.periodKey },
      build: async () => {
        if (s.type === "upcoming_recurring") {
          const items = await upcoming(s.from);
          return { message: upcomingMessage(items, s.label), empty: items.length === 0, belowThreshold: false };
        }
        if (s.type === "quarterly_report") {
          const { assessment: a, quarter } = await loadQuarterlyAssessment(s.periodKey, ctx);
          const lines = ["## Executive summary", ...a.report.summary, "## Top recommendations", ...a.report.adjustments.slice(0, 2), ...a.report.savingsStrategy.slice(0, 1)];
          return { message: { title: `Your ${s.label} financial health report`, lines, url: `/reports?q=${quarter.label}`, amountsShown: true }, empty: a.current.income + a.current.expenses === 0, belowThreshold: false };
        }
        const d = await digestData();
        if (s.type === "daily_summary") {
          const [budget, up] = await Promise.all([overall(ctx.today), upcoming(addDays(s.from, 1))]);
          const unusual = insights.filter((i) => i.code === "unusual_transaction" && i.created_at.slice(0, 10) === now.date).length;
          const m = dailyDigest({ ...d, budget, upcoming: up, unusualCount: unusual }, s.from, s.label);
          return { message: m, empty: m.spent === 0 && up.length === 0, belowThreshold: pref.threshold_minor !== null && m.spent < pref.threshold_minor };
        }
        if (s.type === "weekly_summary") {
          const m = weeklyDigest({ ...d, budget: await overall(ctx.today), upcoming: [], unusualCount: 0 }, s.from, s.to, s.label);
          return { message: m, empty: !m.hasActivity, belowThreshold: false };
        }
        const m = monthlyDigest({ ...d, budget: await overall(s.from), upcoming: [], unusualCount: 0 }, s.from, s.label);
        return { message: m, empty: !m.hasActivity, belowThreshold: false };
      },
    });
  }
  const unusualIds = (recentAlerts ?? []).filter((a) => a.kind === "unusual_transaction").map((a) => a.ref_id);
  const { data: unusualTxns } = unusualIds.length ? await admin.from("transactions").select("id, base_amount_minor").in("id", unusualIds).eq("workspace_id", workspace.id) : { data: [] };
  const amountOf = new Map((unusualTxns ?? []).map((t) => [t.id, Number(t.base_amount_minor)]));
  for (const a of recentAlerts ?? []) {
    const type = ALERT_TYPE[a.kind];
    const pref = prefs.get(type);
    candidates.push({
      type, key: `alert:${a.id}`, label: "a recent alert", inApp: null,
      build: async () => ({
        message: { title: a.title, lines: [a.body], url: "/home", amountsShown: true },
        empty: false,
        belowThreshold: type === "unusual_transaction" && pref?.threshold_minor != null && (amountOf.get(a.ref_id) ?? 0) < pref.threshold_minor,
      }),
    });
  }

  for (const c of candidates) {
    const pref = prefs.get(c.type);
    if (!pref?.enabled) continue;
    const channels = (["email", "push"] as const).filter((ch) => pref.channels.includes(ch) && !doneKeys.has(`${ch}|${c.key}`));
    const needInApp = c.inApp !== null && !inAppKeys.has(`${c.inApp.kind}|${c.inApp.periodKey}`);
    if (channels.length === 0 && !needInApp) continue;
    const built = await c.build();
    if (needInApp && c.inApp && !built.empty && !built.belowThreshold) {
      const body = built.message.lines.filter((l) => !l.startsWith("## ")).slice(0, 3).join(" ").slice(0, 600);
      const { error } = await admin.from("alerts").upsert(
        { workspace_id: workspace.id, kind: c.inApp.kind, ref_id: workspace.id, period_key: c.inApp.periodKey, title: built.message.title.slice(0, 160), body },
        { onConflict: "workspace_id,kind,ref_id,period_key", ignoreDuplicates: true },
      );
      if (!error) result.inApp++;
    }
    const shown = profile.discreet_notifications ? discreet(c.type, c.label, built.message.url) : built.message;
    for (const channel of channels) {
      const d = decide({ channel, inQuiet: quiet, pushSentToday, pushCap: PUSH_DAILY_CAP, hasPushDevice: (subs ?? []).length > 0, hasEmail: !!email && emailConfigured(), belowThreshold: built.belowThreshold, empty: built.empty });
      if (!d.send) {
        if (d.record) {
          await admin.from("notifications").insert({ user_id: userId, type: c.type, channel, dedupe_key: c.key, status: "skipped", reason: d.reason, title: shown.title.slice(0, 200) });
          result.skipped++;
        }
        continue;
      }
      let ok = false;
      let reason: string | null = null;
      if (channel === "email") {
        const { text, html } = renderEmail(shown, appUrl(), PRODUCT_NAME);
        const r = await sendEmail(email!, shown.title, text, html);
        ok = r.ok;
        if (!r.ok) reason = r.error;
      } else {
        const body = shown.lines.find((l) => !l.startsWith("## ")) ?? "";
        for (const sub of subs ?? []) {
          const r = await sendPush(sub, { title: shown.title, body: body.slice(0, 180), url: shown.url });
          if (r.ok) {
            ok = true;
            await admin.from("push_subscriptions").update({ last_success_at: new Date().toISOString() }).eq("id", sub.id);
          } else {
            reason = r.error;
            if (r.gone) await admin.from("push_subscriptions").delete().eq("id", sub.id);
          }
        }
        if (ok) pushSentToday++;
      }
      await admin.from("notifications").insert({ user_id: userId, type: c.type, channel, dedupe_key: c.key, status: ok ? "sent" : "failed", reason: ok ? null : reason, title: shown.title.slice(0, 200) });
      if (ok) result.sent++;
      else result.failed++;
    }
  }
  return result;
}
