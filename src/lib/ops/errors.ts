import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { errorRow } from "./sanitize";

/** Records a server error for the admin dashboard. Never throws. */
export async function logAppError(source: "server" | "cron" | "notification", route: string | null, error: unknown) {
  try {
    await createAdminClient().from("app_errors").insert(errorRow(source, route, error));
  } catch {
    // Logging must never break the request.
  }
}
