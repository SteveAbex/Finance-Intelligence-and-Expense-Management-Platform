import type { Instrumentation } from "next";

export async function register() {}

/** Server errors are counted for the admin dashboard: route pattern, error type and digest only. */
export const onRequestError: Instrumentation.onRequestError = async (error, request) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) return;
  try {
    const [{ createClient }, { errorRow }] = await Promise.all([import("@supabase/supabase-js"), import("@/lib/ops/sanitize")]);
    await createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }).from("app_errors").insert(errorRow("server", request.path, error));
  } catch {
    // Never let error logging fail the request.
  }
};
