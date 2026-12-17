import "server-only";
import * as webpush from "web-push";

/**
 * Delivery adapters, configured by environment:
 * - Email: RESEND_API_KEY (production) or MAILPIT_URL (local development); otherwise not configured.
 * - Push: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and VAPID_SUBJECT.
 */
export type SendResult = { ok: true } | { ok: false; error: string; gone?: boolean };

export const PRODUCT_NAME = process.env.NEXT_PUBLIC_PRODUCT_NAME || "Finance Intelligence";
export const appUrl = () => process.env.APP_URL || "http://localhost:3000";
const emailFrom = () => process.env.EMAIL_FROM || `${PRODUCT_NAME} <notifications@example.com>`;

export function emailConfigured() {
  return !!(process.env.RESEND_API_KEY || process.env.MAILPIT_URL);
}

export async function sendEmail(to: string, subject: string, text: string, html: string): Promise<SendResult> {
  try {
    if (process.env.RESEND_API_KEY) {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { authorization: `Bearer ${process.env.RESEND_API_KEY}`, "content-type": "application/json" },
        body: JSON.stringify({ from: emailFrom(), to: [to], subject, text, html }),
        signal: AbortSignal.timeout(15_000),
      });
      return res.ok ? { ok: true } : { ok: false, error: `resend_${res.status}` };
    }
    if (process.env.MAILPIT_URL) {
      const from = emailFrom().match(/<([^>]+)>/)?.[1] ?? "notifications@example.com";
      const res = await fetch(`${process.env.MAILPIT_URL}/api/v1/send`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ From: { Email: from, Name: PRODUCT_NAME }, To: [{ Email: to }], Subject: subject, Text: text, HTML: html }),
        signal: AbortSignal.timeout(15_000),
      });
      return res.ok ? { ok: true } : { ok: false, error: `mailpit_${res.status}` };
    }
    return { ok: false, error: "email_not_configured" };
  } catch {
    return { ok: false, error: "email_network" };
  }
}

export function pushConfigured() {
  return !!(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY && process.env.VAPID_SUBJECT);
}

let vapidSet = false;
export async function sendPush(sub: { endpoint: string; p256dh: string; auth: string }, payload: { title: string; body: string; url: string }): Promise<SendResult> {
  if (!pushConfigured()) return { ok: false, error: "push_not_configured" };
  if (!vapidSet) {
    webpush.setVapidDetails(process.env.VAPID_SUBJECT!, process.env.VAPID_PUBLIC_KEY!, process.env.VAPID_PRIVATE_KEY!);
    vapidSet = true;
  }
  try {
    await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, JSON.stringify(payload), { TTL: 60 * 60 * 12, urgency: "normal" });
    return { ok: true };
  } catch (e) {
    const status = (e as { statusCode?: number }).statusCode;
    return { ok: false, error: `push_${status ?? "network"}`, gone: status === 404 || status === 410 };
  }
}
