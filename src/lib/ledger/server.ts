import "server-only";
import { cache } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireProfile } from "@/lib/auth/dal";
import type { Database } from "@/lib/database.types";
import { todayIn } from "@/lib/dates";
import { addDays, parseRate, type RateLookup } from "@/lib/domain/transactions";

type Client = SupabaseClient<Database>;

/** Daily table rates older than this are not used; the user is asked for a rate instead. */
const MAX_RATE_AGE_DAYS = 7;

export function rateLookup(supabase: Client): RateLookup {
  return async (from, to, date) => {
    const since = addDays(date, -MAX_RATE_AGE_DAYS);
    const { data } = await supabase
      .from("fx_rates")
      .select("rate_date, base, quote, rate")
      .or(`and(base.eq.${from},quote.eq.${to}),and(base.eq.${to},quote.eq.${from})`)
      .lte("rate_date", date)
      .gte("rate_date", since)
      .order("rate_date", { ascending: false })
      .limit(2);
    const row = data?.[0];
    if (!row) return null;
    if (row.base === from) return { rate: String(row.rate), date: row.rate_date };
    // Inverse rate, to 10 decimal places.
    const scaled = parseRate(String(row.rate));
    if (!scaled) return null;
    const inv = (10n ** 20n + scaled / 2n) / scaled;
    const whole = inv / 10n ** 10n;
    const frac = (inv % 10n ** 10n).toString().padStart(10, "0");
    return { rate: `${whole}.${frac}`, date: row.rate_date };
  };
}

type Profile = Database["public"]["Tables"]["profiles"]["Row"];
type Workspace = { id: string; name: string; base_currency: string | null };

/**
 * Accounts, categories and currencies for one user's workspace. Used with the user's session (loadLedger)
 * or, by scheduled jobs, with the service client: every query below filters by workspace explicitly.
 */
export async function buildLedgerContext(supabase: Client, user: { id: string; email?: string }, profile: Profile, workspace: Workspace) {
  const [currencies, wallets, categories] = await Promise.all([
    supabase.from("currencies").select("code, name, symbol, minor_units").order("code"),
    supabase.from("wallets").select("id, name, type, currency, archived_at").eq("workspace_id", workspace.id).order("created_at"),
    supabase.from("categories").select("id, name, applies_to, parent_id, archived_at, is_essential, is_fixed").eq("workspace_id", workspace.id).order("sort_order").order("name"),
  ]);
  if (currencies.error || wallets.error || categories.error) throw new Error("Could not load your accounts and categories");
  return {
    supabase,
    user,
    profile,
    workspace,
    currencies: currencies.data,
    wallets: wallets.data,
    categories: categories.data,
    baseCurrency: workspace.base_currency as string,
    today: todayIn(profile.time_zone ?? "Africa/Lagos"),
  };
}

export type LedgerContext = Awaited<ReturnType<typeof buildLedgerContext>>;

/** Everything the transaction forms and actions need, loaded once per request. */
export const loadLedger = cache(async (): Promise<LedgerContext> => {
  const { supabase, user, profile, workspace } = await requireProfile();
  return buildLedgerContext(supabase, user, profile, workspace);
});

/** Replaces a transaction's tags, creating tag rows by name as needed. */
export async function setTransactionTags(supabase: Client, workspaceId: string, transactionId: string, names: string[]) {
  await supabase.from("transaction_tags").delete().eq("transaction_id", transactionId);
  if (names.length === 0) return;
  const { data: existing } = await supabase.from("tags").select("id, name").eq("workspace_id", workspaceId);
  const byName = new Map((existing ?? []).map((t) => [t.name.trim().toLowerCase(), t.id]));
  const missing = names.filter((n) => !byName.has(n.trim().toLowerCase()));
  if (missing.length) {
    const { data: created } = await supabase.from("tags").insert(missing.map((name) => ({ workspace_id: workspaceId, name: name.trim() }))).select("id, name");
    for (const t of created ?? []) byName.set(t.name.trim().toLowerCase(), t.id);
  }
  const ids = [...new Set(names.map((n) => byName.get(n.trim().toLowerCase())).filter((x): x is string => !!x))];
  if (ids.length) await supabase.from("transaction_tags").insert(ids.map((tag_id) => ({ transaction_id: transactionId, tag_id })));
}
