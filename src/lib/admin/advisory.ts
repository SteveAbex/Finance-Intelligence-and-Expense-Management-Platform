import "server-only";
import { fyQuarter } from "@/lib/domain/notify";
import { addDays } from "@/lib/domain/transactions";
import { loadBudgetStatuses } from "@/lib/ledger/budgets";
import { refreshInsights } from "@/lib/ledger/insights";
import { loadQuarterlyAssessment } from "@/lib/ledger/reports";
import { buildLedgerContext } from "@/lib/ledger/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export const PURPOSE_LABEL: Record<string, string> = {
  budgeting: "Help with budgeting",
  savings: "Help with saving",
  debt: "Help with debt",
  general_review: "General financial review",
};
export const SCOPE_LABEL: Record<string, string> = {
  report: "Summary report only",
  report_and_transactions: "Summary report and transactions (last 90 days)",
};

/**
 * Builds the structured review for an advisor. The database call checks the advisor's role, a
 * two-step-verified session and an active grant from the user, and records the access; only after it
 * succeeds is the user's data read (with the service client, filtered to that user's workspace).
 */
export async function loadAdvisoryReview(grantId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(grantId)) return null;
  const supabase = await createClient();
  const { data: opened, error } = await supabase.rpc("advisor_open_grant", { p_grant: grantId });
  const g = opened?.[0];
  if (error || !g) return null;

  const admin = createAdminClient();
  const [{ data: profile }, { data: workspace }] = await Promise.all([
    admin.from("profiles").select("*").eq("user_id", g.user_id).single(),
    admin.from("workspaces").select("id, name, base_currency").eq("id", g.workspace_id).single(),
  ]);
  if (!profile || !workspace) return null;
  const ctx = await buildLedgerContext(admin, { id: g.user_id }, profile, workspace);

  const [quarterly, budgets, insights, notes] = await Promise.all([
    // The current quarter to date: an advisor needs the most recent picture.
    loadQuarterlyAssessment(fyQuarter(ctx.today, profile.fy_start_month ?? 1).label, ctx),
    loadBudgetStatuses(undefined, ctx),
    refreshInsights(ctx),
    admin.from("advisory_notes").select("id, body, created_at").eq("grant_id", grantId).order("created_at"),
  ]);
  let transactions: { occurred_on: string; kind: string; description: string; category: string | null; amount_minor: number }[] | null = null;
  if (g.scope === "report_and_transactions") {
    const { data } = await supabase.rpc("advisor_transactions", { p_grant: grantId, p_from: addDays(ctx.today, -90), p_to: ctx.today });
    transactions = (data ?? []).map((t) => ({ ...t, amount_minor: Number(t.amount_minor) }));
  }
  return {
    grant: { ...g, id: grantId },
    quarterly,
    budgets,
    insights: insights.filter((i) => i.status !== "dismissed"),
    notes: notes.data ?? [],
    transactions,
  };
}
