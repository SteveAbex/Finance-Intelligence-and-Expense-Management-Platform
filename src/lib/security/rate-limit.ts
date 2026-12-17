import "server-only";
import { createHmac } from "node:crypto";
import { headers } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";
import { serverEnv } from "@/lib/server-env";

/**
 * Limits per bucket (requests per window). Sign-in, sign-up and reset limits apply per IP address and
 * per email, on top of Supabase Auth's own limits; the others apply per signed-in user.
 */
export const LIMITS = {
  // Failed attempts only (successful sign-ins are not counted). IP limits are generous because mobile
  // networks put many people behind one address.
  signInFailIp: { limit: 50, windowSeconds: 900 },
  signInFailEmail: { limit: 8, windowSeconds: 900 },
  mfaFail: { limit: 8, windowSeconds: 900 },
  signUpIp: { limit: 30, windowSeconds: 3600 },
  passwordResetIp: { limit: 30, windowSeconds: 3600 },
  passwordResetEmail: { limit: 3, windowSeconds: 3600 },
  passwordChange: { limit: 5, windowSeconds: 900 },
  exportData: { limit: 10, windowSeconds: 3600 },
  exportTransactions: { limit: 30, windowSeconds: 3600 },
  reportDownload: { limit: 30, windowSeconds: 3600 },
  receiptUpload: { limit: 60, windowSeconds: 3600 },
  import: { limit: 20, windowSeconds: 3600 },
  accountDelete: { limit: 5, windowSeconds: 3600 },
  advisoryShare: { limit: 10, windowSeconds: 3600 },
  adminWrite: { limit: 60, windowSeconds: 3600 },
  // Entries recorded offline, sent one by one when the connection returns.
  offlineSync: { limit: 500, windowSeconds: 3600 },
} as const;
export type Bucket = keyof typeof LIMITS;

/** A keyed hash, so the stored key reveals neither the IP address nor the email. */
export function limitKey(bucket: Bucket, subject: string, secret: string) {
  return `${bucket}:${createHmac("sha256", secret).update(subject.trim().toLowerCase()).digest("base64url").slice(0, 32)}`;
}

/** The client's IP address as reported by the hosting proxy (Vercel sets x-forwarded-for). */
export async function clientIp() {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown";
}

/**
 * Returns true when the request may go ahead. If the limit store cannot be reached, requests are
 * allowed (Supabase Auth's own limits still apply) rather than locking everyone out.
 */
export async function allow(bucket: Bucket, subject: string): Promise<boolean> {
  const { limit, windowSeconds } = LIMITS[bucket];
  try {
    const { SUPABASE_SECRET_KEY } = serverEnv();
    const { data, error } = await createAdminClient().rpc("check_rate_limit", {
      p_key: limitKey(bucket, subject, SUPABASE_SECRET_KEY), p_limit: limit, p_window_seconds: windowSeconds,
    });
    if (error) return true;
    return data !== false;
  } catch {
    return true;
  }
}

/** True while the number of recorded failures is under the bucket's limit (does not add one). */
export async function underFailureLimit(bucket: Bucket, subject: string): Promise<boolean> {
  const { limit, windowSeconds } = LIMITS[bucket];
  try {
    const { SUPABASE_SECRET_KEY } = serverEnv();
    const { data, error } = await createAdminClient().rpc("rate_limit_hits", { p_key: limitKey(bucket, subject, SUPABASE_SECRET_KEY), p_window_seconds: windowSeconds });
    if (error) return true;
    return (data ?? 0) < limit;
  } catch {
    return true;
  }
}

/** Records one failure (for example a wrong password). */
export async function recordFailure(bucket: Bucket, subject: string) {
  await allow(bucket, subject);
}

export const TOO_MANY = "Too many attempts. Please wait a few minutes and try again.";
