import "server-only";
import { z } from "zod";

const serverSchema = z.object({
  /** Supabase secret (service role) key. Server only: scheduled jobs, account deletion, rate limits, advisory reviews. Never sent to the browser. */
  SUPABASE_SECRET_KEY: z.string().min(20),
});

export function serverEnv() {
  const parsed = serverSchema.safeParse({ SUPABASE_SECRET_KEY: process.env.SUPABASE_SECRET_KEY });
  if (!parsed.success) {
    throw new Error("Missing SUPABASE_SECRET_KEY. See .env.example.");
  }
  return parsed.data;
}
