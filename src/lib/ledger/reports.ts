import "server-only";
import { addDays } from "@/lib/domain/transactions";
import { fyQuarter } from "@/lib/domain/notify";
import { assessQuarter } from "@/lib/domain/quarterly";
import type { SummaryRow } from "@/lib/domain/dashboard";
import { loadGoals } from "@/lib/ledger/budgets";
import { refreshInsights } from "@/lib/ledger/insights";
import { loadLedger, type LedgerContext } from "@/lib/ledger/server";
import { formatMinor } from "@/lib/money";

/** Quarter start date from a label such as "2026-Q4" or "FY2026-Q3"; null when invalid. */
export function quarterStartFromLabel(label: string, fyStartMonth: number): string | null {
  const m = /^(?:FY)?(\d{4})-Q([1-4])$/.exec(label);
  if (!m) return null;
  const month0 = fyStartMonth - 1 + (Number(m[2]) - 1) * 3;
  const y = Number(m[1]) + Math.floor(month0 / 12);
  return `${y}-${String((month0 % 12) + 1).padStart(2, "0")}-01`;
}

/** The quarter's assessment (defaults to the last complete quarter). */
export async function loadQuarterlyAssessment(label?: string, ctx?: LedgerContext) {
  const ledger = ctx ?? (await loadLedger());
  const { supabase, workspace, profile, today, categories, wallets, currencies, baseCurrency } = ledger;
  const fy = profile.fy_start_month ?? 1;
  const current = fyQuarter(today, fy);
  const start = (label && quarterStartFromLabel(label, fy)) || fyQuarter(addDays(current.start, -1), fy).start;
  const quarter = fyQuarter(start > current.start ? current.start : start, fy);
  const previous = fyQuarter(addDays(quarter.start, -1), fy);
  const base = currencies.find((c) => c.code === baseCurrency)!;
  const fmt = (m: number) => formatMinor(m, base);

  const [{ data: rows, error }, { data: budget }, goals, insights] = await Promise.all([
    supabase.rpc("ledger_summary", { p_workspace: workspace.id, p_from: previous.start, p_to: quarter.end }),
    supabase.from("budgets").select("amount_minor").eq("workspace_id", workspace.id).is("category_id", null).maybeSingle(),
    loadGoals(ledger),
    refreshInsights(ledger),
  ]);
  if (error) throw new Error("Could not load the quarter");
  const catName = new Map(categories.map((c) => [c.id, c.name]));
  const assessment = assessQuarter({
    rows: rows.map((r) => ({ ...r, base_amount_minor: Number(r.base_amount_minor), base_interest_minor: Number(r.base_interest_minor) })) as SummaryRow[],
    wallets,
    quarter: { ...quarter, label: quarter.label.replace("-", " ") },
    previous: { ...previous, label: previous.label.replace("-", " ") },
    monthlyBudget: budget ? Number(budget.amount_minor) : null,
    savingsTargetPct: profile.savings_target_pct === null ? null : Number(profile.savings_target_pct),
    goals: goals.map((g) => ({ name: g.name, status: g.status, onTrack: g.progress.onTrack, achieved: g.progress.achieved })),
    insights: insights.map((i) => ({ code: i.code, title: i.narrative.title, impact_minor: i.impact_minor, confidence: i.confidence })),
    categoryName: (id) => catName.get(id) ?? "Category",
    parentOf: new Map(categories.map((c) => [c.id, c.parent_id])),
    fmt,
    today,
  });
  return { assessment, quarter, previous, current, base, fmt, name: ledger.profile.full_name, currencyCode: base.code };
}
