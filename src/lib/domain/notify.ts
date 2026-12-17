/**
 * Notification scheduling and wording. Pure functions: what is due, on which channel, and what it says.
 * Delivery (email, push, in-app) happens in src/lib/notify. All amounts are base-currency minor units.
 */
import { addMonths, endOfMonth, startOfMonth, startOfWeek } from "@/lib/domain/dashboard";
import { addDays } from "@/lib/domain/transactions";

export type NotificationType =
  | "daily_summary" | "weekly_summary" | "monthly_summary" | "quarterly_report"
  | "budget_alert" | "unusual_transaction" | "upcoming_recurring";

export type Pref = { type: string; enabled: boolean; channels: string[]; send_at: string | null; threshold_minor: number | null };

export type LocalNow = { date: string; time: string };

/** The user's local date and HH:MM time for a UTC instant. */
export function localNow(nowUtc: Date, timeZone: string): LocalNow {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(nowUtc);
  const get = (t: string) => parts.find((p) => p.type === t)!.value;
  return { date: `${get("year")}-${get("month")}-${get("day")}`, time: `${get("hour")}:${get("minute")}` };
}

/** True when `time` falls in the quiet window, which may wrap past midnight (22:00–07:00). */
export function inQuietHours(time: string, start: string, end: string) {
  const t = time.slice(0, 5);
  const s = start.slice(0, 5);
  const e = end.slice(0, 5);
  if (s === e) return false;
  return s < e ? t >= s && t < e : t >= s || t < e;
}

export type Scheduled = { type: NotificationType; periodKey: string; from: string; to: string; label: string };

const fmtDay = (d: string) => new Date(d + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const fmtMonth = (d: string) => new Date(d + "T00:00:00Z").toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });

/** Financial-year quarter containing `date`: its start, end and a label such as "2026-Q4". */
export function fyQuarter(date: string, fyStartMonth = 1) {
  const [y, m] = date.split("-").map(Number);
  const offset = (m - fyStartMonth + 12) % 12;
  const qIndex = Math.floor(offset / 3);
  const start = addMonths(`${y}-${String(m).padStart(2, "0")}-01`, -(offset % 3));
  const end = endOfMonth(addMonths(start, 2));
  const fyYear = m >= fyStartMonth ? y : y - 1;
  const label = fyStartMonth === 1 ? `${fyYear}-Q${qIndex + 1}` : `FY${fyYear}-Q${qIndex + 1}`;
  return { start, end, label };
}

/**
 * Scheduled messages that are due now: each covers a period that has ended (today for the daily summary,
 * after its send time). A message stays due until it is recorded, so a missed run catches up.
 */
export function scheduledDue(prefs: Pref[], now: LocalNow, fyStartMonth = 1): Scheduled[] {
  const out: Scheduled[] = [];
  for (const p of prefs) {
    if (!p.enabled) continue;
    const at = (p.send_at ?? "09:00").slice(0, 5);
    const afterTime = now.time >= at;
    switch (p.type) {
      case "daily_summary":
        if (afterTime) out.push({ type: "daily_summary", periodKey: now.date, from: now.date, to: now.date, label: fmtDay(now.date) });
        break;
      case "upcoming_recurring":
        if (afterTime) out.push({ type: "upcoming_recurring", periodKey: now.date, from: addDays(now.date, 1), to: addDays(now.date, 1), label: fmtDay(addDays(now.date, 1)) });
        break;
      case "weekly_summary": {
        const thisMonday = startOfWeek(now.date);
        if (now.date > thisMonday || afterTime) {
          const from = addDays(thisMonday, -7);
          out.push({ type: "weekly_summary", periodKey: from, from, to: addDays(thisMonday, -1), label: `week of ${fmtDay(from)}` });
        }
        break;
      }
      case "monthly_summary": {
        const first = startOfMonth(now.date);
        if (now.date > first || afterTime) {
          const from = addMonths(first, -1);
          out.push({ type: "monthly_summary", periodKey: from.slice(0, 7), from, to: endOfMonth(from), label: fmtMonth(from) });
        }
        break;
      }
      case "quarterly_report": {
        const cur = fyQuarter(now.date, fyStartMonth);
        if (now.date > cur.start || afterTime) {
          const prev = fyQuarter(addDays(cur.start, -1), fyStartMonth);
          out.push({ type: "quarterly_report", periodKey: prev.label, from: prev.start, to: prev.end, label: prev.label.replace("-", " ") });
        }
        break;
      }
    }
  }
  return out;
}

export type Message = { title: string; lines: string[]; url: string; amountsShown: boolean };

/** Wording that never shows amounts, for discreet mode and lock screens. */
export function discreet(type: NotificationType, label: string, url: string): Message {
  const titles: Record<NotificationType, string> = {
    daily_summary: "Your daily summary is ready",
    weekly_summary: "Your weekly summary is ready",
    monthly_summary: "Your monthly report is ready",
    quarterly_report: "Your quarterly financial health report is ready",
    budget_alert: "A budget needs your attention",
    unusual_transaction: "Please check a recent payment",
    upcoming_recurring: "You have payments due soon",
  };
  return { title: titles[type], lines: [`Open the app to see the details for ${label}.`], url, amountsShown: false };
}

export type Decision = { send: true } | { send: false; record: boolean; reason: string };

/**
 * Whether to send on a channel now. `record: false` means try again on a later run (quiet hours);
 * `record: true` means the decision is final and is logged so it is not retried.
 */
export function decide(opts: {
  channel: "email" | "push";
  inQuiet: boolean;
  pushSentToday: number;
  pushCap: number;
  hasPushDevice: boolean;
  hasEmail: boolean;
  belowThreshold: boolean;
  empty: boolean;
}): Decision {
  if (opts.belowThreshold) return { send: false, record: true, reason: "below_threshold" };
  if (opts.empty) return { send: false, record: true, reason: "nothing_to_report" };
  if (opts.channel === "email") return opts.hasEmail ? { send: true } : { send: false, record: true, reason: "no_email" };
  if (!opts.hasPushDevice) return { send: false, record: true, reason: "no_device" };
  if (opts.inQuiet) return { send: false, record: false, reason: "quiet_hours" };
  if (opts.pushSentToday >= opts.pushCap) return { send: false, record: true, reason: "daily_cap" };
  return { send: true };
}

export const PUSH_DAILY_CAP = 5;

const ESC: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ESC[c]);

export function renderEmail(m: Message, appUrl: string, productName: string) {
  const link = new URL(m.url, appUrl).toString();
  const text = [m.title, "", ...m.lines.map((l) => (l.startsWith("## ") ? `\n${l.slice(3)}` : l)), "", `Open: ${link}`, "", `You can change these emails in ${productName} under Settings > Notifications.`].join("\n");
  const body = m.lines
    .map((l) => (l.startsWith("## ") ? `<h3 style="margin:16px 0 4px;font-size:15px">${escapeHtml(l.slice(3))}</h3>` : `<p style="margin:4px 0">${escapeHtml(l)}</p>`))
    .join("");
  const html = `<!doctype html><html><body style="font-family:system-ui,sans-serif;color:#111;max-width:560px;margin:0 auto;padding:16px">
<h2 style="font-size:18px">${escapeHtml(m.title)}</h2>${body}
<p style="margin-top:20px"><a href="${escapeHtml(link)}" style="background:#0f766e;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none">Open ${escapeHtml(productName)}</a></p>
<p style="color:#666;font-size:12px;margin-top:24px">You can change these emails in Settings &gt; Notifications.</p></body></html>`;
  return { text, html };
}
