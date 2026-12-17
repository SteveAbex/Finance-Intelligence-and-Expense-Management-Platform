import "server-only";
import { budgetAlerts, budgetStatuses, goalProgress, type BudgetStatus } from "@/lib/domain/budgets";
import { endOfMonth, startOfMonth, type SummaryRow } from "@/lib/domain/dashboard";
import { loadLedger, type LedgerContext } from "@/lib/ledger/server";
import { formatMinor } from "@/lib/money";

async function monthRows(month: string, ctx?: LedgerContext) {
  const { supabase, workspace } = ctx ?? (await loadLedger());
  const { data, error } = await supabase.rpc("ledger_summary", { p_workspace: workspace.id, p_from: startOfMonth(month), p_to: endOfMonth(month) });
  if (error) throw new Error("Could not load spending");
  return data.map((r) => ({ ...r, base_amount_minor: Number(r.base_amount_minor), base_interest_minor: Number(r.base_interest_minor) })) as SummaryRow[];
}

/** Budgets for a month with what has been spent against each. */
export async function loadBudgetStatuses(month?: string, ctx?: LedgerContext) {
  const ledger = ctx ?? (await loadLedger());
  const { supabase, workspace, categories, currencies, baseCurrency, today } = ledger;
  const m = startOfMonth(month ?? today);
  const [{ data: budgets, error }, rows] = await Promise.all([
    supabase.from("budgets").select("id, category_id, amount_minor, alert_threshold_pct").eq("workspace_id", workspace.id),
    monthRows(m, ledger),
  ]);
  if (error) throw new Error("Could not load budgets");
  const parentOf = new Map(categories.map((c) => [c.id, c.parent_id]));
  const catName = new Map(categories.map((c) => [c.id, c.name]));
  const statuses = budgetStatuses(budgets.map((b) => ({ ...b, amount_minor: Number(b.amount_minor) })), rows, parentOf, m, today);
  const nameOf = (s: BudgetStatus) => (s.categoryId ? catName.get(s.categoryId) ?? "Category" : "Overall");
  const base = currencies.find((c) => c.code === baseCurrency)!;
  // Overall first, then the categories closest to (or over) their limit.
  statuses.sort((a, b) => (a.categoryId === null ? -1 : b.categoryId === null ? 1 : b.utilisation - a.utilisation));
  return { month: m, statuses: statuses.map((s) => ({ ...s, name: nameOf(s) })), base, isCurrent: m === startOfMonth(today) };
}

/** Raises this month's budget alerts that have not been raised yet (unique per budget, kind and month). */
export async function refreshBudgetAlerts(ctx?: LedgerContext) {
  const ledger = ctx ?? (await loadLedger());
  const { supabase, workspace, today } = ledger;
  const { month, statuses, base } = await loadBudgetStatuses(today, ledger);
  const drafts = budgetAlerts(statuses, (s) => (s as (typeof statuses)[number]).name, month, (m) => formatMinor(m, base));
  if (drafts.length === 0) return;
  await supabase.from("alerts").upsert(drafts.map((d) => ({ ...d, workspace_id: workspace.id })), { onConflict: "workspace_id,kind,ref_id,period_key", ignoreDuplicates: true });
}

/** Goals with their current amount (linked account balance, or starting amount plus contributions) and progress. */
export async function loadGoals(ctx?: LedgerContext) {
  const { supabase, workspace, currencies, today, wallets } = ctx ?? (await loadLedger());
  const [{ data: goals, error }, { data: contributions }, { data: balances }] = await Promise.all([
    supabase.from("goals").select("*").eq("workspace_id", workspace.id).order("created_at"),
    supabase.from("goal_contributions").select("id, goal_id, occurred_on, amount_minor, note").eq("workspace_id", workspace.id).order("occurred_on", { ascending: false }),
    supabase.from("wallet_balances").select("wallet_id, balance_minor").eq("workspace_id", workspace.id),
  ]);
  if (error) throw new Error("Could not load goals");
  const bal = new Map((balances ?? []).map((b) => [b.wallet_id, Number(b.balance_minor ?? 0)]));
  const walletName = new Map(wallets.map((w) => [w.id, w.name]));
  return goals.map((g) => {
    const own = (contributions ?? []).filter((c) => c.goal_id === g.id);
    const current = g.linked_wallet_id ? bal.get(g.linked_wallet_id) ?? 0 : Number(g.starting_minor) + own.reduce((a, c) => a + Number(c.amount_minor), 0);
    const cur = currencies.find((c) => c.code === g.currency)!;
    return {
      ...g,
      cur,
      linkedWalletName: g.linked_wallet_id ? walletName.get(g.linked_wallet_id) ?? null : null,
      contributions: own,
      progress: goalProgress(
        { target_minor: Number(g.target_minor), target_date: g.target_date, created_at: g.created_at, contribution_frequency: (g.contribution_frequency as "weekly" | "monthly" | null) ?? null },
        current,
        today,
      ),
    };
  });
}

/**
 * Marks goals that have reached their target as achieved (in the database and in the given list) and raises
 * a one-off alert for each. The list is updated in place: re-reading in the same render would return
 * Next.js's memoised GET response.
 */
export async function syncGoalAchievements(goals: Awaited<ReturnType<typeof loadGoals>>, ctx?: LedgerContext) {
  const { supabase, workspace } = ctx ?? (await loadLedger());
  const reached = goals.filter((g) => g.status === "active" && g.progress.achieved && !g.achieved_at);
  if (reached.length === 0) return false;
  const now = new Date().toISOString();
  for (const g of reached) {
    const { error } = await supabase.from("goals").update({ status: "achieved", achieved_at: now }).eq("id", g.id);
    if (!error) {
      g.status = "achieved";
      g.achieved_at = now;
    }
  }
  await supabase.from("alerts").upsert(
    reached.map((g) => ({
      workspace_id: workspace.id, kind: "goal_achieved", ref_id: g.id, period_key: "once",
      title: `Goal reached: ${g.name}`, body: `You have reached your target of ${formatMinor(Number(g.target_minor), g.cur)}.`,
    })),
    { onConflict: "workspace_id,kind,ref_id,period_key", ignoreDuplicates: true },
  );
  return true;
}
