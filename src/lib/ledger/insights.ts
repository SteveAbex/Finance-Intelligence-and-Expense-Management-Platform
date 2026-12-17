import "server-only";
import { cache } from "react";
import { aiConfigured, aiNarrative } from "@/lib/ai/narrate";
import { addMonths, startOfMonth } from "@/lib/domain/dashboard";
import { dedupeKey, detectInsights, factsHash, type EngineTxn, type Finding, type InsightCode, type Confidence } from "@/lib/domain/insights";
import { displayFacts, fillSubject, SUBJECT_TOKEN, templateNarrative, type Narrative } from "@/lib/domain/narrative";
import type { Json } from "@/lib/database.types";
import { loadBudgetStatuses } from "@/lib/ledger/budgets";
import { loadLedger, type LedgerContext } from "@/lib/ledger/server";
import { formatMinor } from "@/lib/money";

/** Posted, non-deleted transactions of the last 7 months (enough for every detector's history window). */
async function recentTransactions(ctx: LedgerContext): Promise<EngineTxn[]> {
  const { supabase, workspace, today } = ctx;
  const { data, error } = await supabase.rpc("insight_rows", { p_workspace: workspace.id, p_from: addMonths(startOfMonth(today), -7), p_to: today });
  if (error) throw new Error("Could not load transactions for insights");
  type Row = [string, string, string, number, number | null, string | null, string | null, string | null, string, boolean | null, boolean | null];
  return (data as unknown as Row[]).map(([id, occurred_on, kind, amt, interest, category_id, from_wallet_id, to_wallet_id, description, is_essential, is_fixed]) => ({
    id, occurred_on, kind, base_amount_minor: Number(amt), base_interest_minor: interest === null ? null : Number(interest),
    category_id, from_wallet_id, to_wallet_id, description, is_essential, is_fixed,
  }));
}

export type StoredInsight = {
  id: string;
  code: InsightCode;
  confidence: Confidence;
  subject_key: string;
  narrative: Narrative;
  narrative_source: "template" | "ai";
  impact_minor: number;
  status: string;
  feedback: string | null;
  created_at: string;
};

/**
 * Runs the rules engine on the user's ledger, stores new or changed findings, and returns the current ones
 * (most certain and valuable first, dismissed ones excluded). Wording is regenerated only when facts change.
 * AI wording is used only when an API key is configured and the user consented to AI insights.
 */
/** Runs the detectors, stores new or changed findings and returns the current findings' keys. */
async function runEngine(ctx: LedgerContext): Promise<string[]> {
  const { supabase, workspace, profile, user, categories, wallets, today, currencies, baseCurrency } = ctx;
  const base = currencies.find((c) => c.code === baseCurrency)!;
  const fmt = (m: number) => formatMinor(m, base);
  const [txns, budgets, { data: confirmed }, { data: consents }] = await Promise.all([
    recentTransactions(ctx),
    loadBudgetStatuses(today, ctx),
    supabase.from("insights").select("subject_key, status_changed_at").eq("workspace_id", workspace.id).eq("code", "forgotten_subscription").eq("status", "confirmed_needed"),
    supabase.from("current_consents").select("purpose, granted").eq("user_id", user.id).eq("purpose", "ai_insights"),
  ]);
  const confirmedSubscriptions = new Map<string, string>();
  for (const r of confirmed ?? []) if (r.status_changed_at) confirmedSubscriptions.set(r.subject_key, r.status_changed_at.slice(0, 10));

  const findings = detectInsights({
    today, txns, categories, wallets, budgets: budgets.statuses, confirmedSubscriptions,
    savingsTargetPct: profile.savings_target_pct === null ? null : Number(profile.savings_target_pct),
  });
  const useAi = aiConfigured() && (consents ?? []).some((c) => c.purpose === "ai_insights" && c.granted);

  const keys = findings.map(dedupeKey);
  const existing = new Map<string, { id: string; facts_hash: string }>();
  for (let i = 0; i < keys.length; i += 100) {
    const { data } = await supabase.from("insights").select("id, dedupe_key, facts_hash").eq("workspace_id", workspace.id).in("dedupe_key", keys.slice(i, i + 100));
    for (const r of data ?? []) existing.set(r.dedupe_key, r);
  }

  const word = async (f: Finding) => {
    const display = displayFacts(f, fmt);
    const template = templateNarrative(f, display);
    if (useAi) {
      const draft = templateNarrative({ ...f, subjectLabel: SUBJECT_TOKEN }, display);
      const fields = Object.fromEntries(Object.entries(draft).filter(([k]) => k !== "title"));
      const ai = await aiNarrative(f, display, fields);
      if (ai) return { narrative: { title: template.title, ...fillSubject(ai, f.subjectLabel) } as Narrative, source: "ai" as const };
    }
    return { narrative: template, source: "template" as const };
  };

  const inserts = [];
  for (const f of findings) {
    const key = dedupeKey(f);
    const hash = factsHash(f);
    const prev = existing.get(key);
    if (prev && prev.facts_hash === hash) continue;
    const { narrative, source } = await word(f);
    const row = { facts: f.facts as unknown as NonNullable<Json>, facts_hash: hash, narrative: narrative as unknown as NonNullable<Json>, narrative_source: source, impact_minor: f.impactMinor, confidence: f.confidence };
    if (prev) await supabase.from("insights").update(row).eq("id", prev.id);
    else inserts.push({ ...row, workspace_id: workspace.id, code: f.code, dedupe_key: key, subject_key: f.subjectKey, period_key: f.periodKey });
  }
  if (inserts.length) await supabase.from("insights").upsert(inserts, { onConflict: "workspace_id,dedupe_key", ignoreDuplicates: true });

  // Unusual payments also raise a dashboard alert (once per transaction).
  const unusual = findings.filter((f) => f.code === "unusual_transaction");
  if (unusual.length) {
    await supabase.from("alerts").upsert(
      unusual.map((f) => ({
        workspace_id: workspace.id, kind: "unusual_transaction", ref_id: f.subjectKey, period_key: f.periodKey,
        title: `Unusual payment: ${f.subjectLabel}`.slice(0, 160),
        body: `${fmt((f.facts.amount as { minor: number }).minor)} is much larger than your usual ${(f.facts.category as { value: string }).value} payment of ${fmt((f.facts.usual as { minor: number }).minor)}. Check it is correct.`.slice(0, 600),
      })),
      { onConflict: "workspace_id,kind,ref_id,period_key", ignoreDuplicates: true },
    );
  }
  return keys;
}

export const refreshInsights = cache(async (ctx?: LedgerContext): Promise<StoredInsight[]> => {
  const ledger = ctx ?? (await loadLedger());
  const { supabase, workspace, today } = ledger;
  // Re-run the engine only when something it reads has changed (or on a new day).
  const [{ data: fingerprint }, { data: run }] = await Promise.all([
    supabase.rpc("insight_fingerprint", { p_workspace: workspace.id, p_today: today }),
    supabase.from("insight_runs").select("fingerprint, dedupe_keys").eq("workspace_id", workspace.id).maybeSingle(),
  ]);
  let keys: string[];
  if (run && fingerprint && run.fingerprint === fingerprint) keys = run.dedupe_keys;
  else {
    keys = await runEngine(ledger);
    if (fingerprint) {
      await supabase.from("insight_runs").upsert({ workspace_id: workspace.id, fingerprint, dedupe_keys: keys.slice(0, 500), ran_at: new Date().toISOString() }, { onConflict: "workspace_id" });
    }
  }
  if (keys.length === 0) return [];
  const rows: StoredInsight[] = [];
  for (let i = 0; i < keys.length; i += 100) {
    const { data, error } = await supabase
      .from("insights")
      .select("id, dedupe_key, code, confidence, subject_key, narrative, narrative_source, impact_minor, status, feedback, created_at")
      .eq("workspace_id", workspace.id)
      .in("dedupe_key", keys.slice(i, i + 100));
    if (error) throw new Error("Could not load insights");
    rows.push(...(data as unknown as StoredInsight[]));
  }
  const order = new Map(keys.map((k, i) => [k, i]));
  return rows
    .filter((r) => r.status !== "dismissed" && r.status !== "confirmed_needed")
    .map((r) => ({ ...r, impact_minor: Number(r.impact_minor) }))
    .sort((a, b) => order.get((a as unknown as { dedupe_key: string }).dedupe_key)! - order.get((b as unknown as { dedupe_key: string }).dedupe_key)!);
});
