import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/ui";
import { aiConfigured } from "@/lib/ai/narrate";
import { CONFIDENCE_LABEL, type Confidence } from "@/lib/domain/insights";
import { refreshInsights } from "@/lib/ledger/insights";
import { loadLedger } from "@/lib/ledger/server";
import { formatMinor } from "@/lib/money";
import { InsightCard } from "./insight-card";

export const metadata: Metadata = { title: "Insights" };

const SUPPORT_CODES = new Set(["savings_decline", "rising_obligations", "excess_discretionary", "category_overspend", "budget_exceeded", "lifestyle_inflation"]);

const GROUPS: { key: Confidence; description: string }[] = [
  { key: "confirmed", description: "Clear from your own numbers." },
  { key: "needs_confirmation", description: "Only you can tell whether these are right. Confirm or dismiss them." },
  { key: "potential", description: "Unusual patterns that may be nothing. Worth a quick check." },
];

export default async function InsightsPage() {
  const { supabase, user, currencies, baseCurrency } = await loadLedger();
  const [insights, { data: consents }] = await Promise.all([
    refreshInsights(),
    supabase.from("current_consents").select("purpose, granted").eq("user_id", user.id).eq("purpose", "ai_insights"),
  ]);
  const base = currencies.find((c) => c.code === baseCurrency)!;
  const atStake = insights.reduce((a, i) => a + i.impact_minor, 0);
  const consented = (consents ?? []).some((c) => c.granted);
  // Two or more open warning findings: offer a free review. Nothing is shared unless the user chooses to.
  const warnings = new Set(insights.filter((i) => SUPPORT_CODES.has(i.code) && i.status !== "dismissed").map((i) => i.code));

  return (
    <>
      <PageHeader title="Insights" description="Patterns in your spending and saving, worked out from your own transactions, with a practical next step for each."
        actions={<Link href="/reports" className="inline-flex min-h-11 items-center rounded-lg border border-border bg-surface px-4 text-sm font-semibold hover:bg-surface-2">Quarterly report</Link>} />
      {insights.length === 0 ? (
        <section className="rounded-xl border border-border bg-surface p-6 text-sm">
          <h2 className="font-semibold">Nothing needs your attention right now</h2>
          <p className="mt-1 text-muted">
            Insights appear as your history grows. Most checks compare this month with your last 3 to 6 months, so keep adding transactions or{" "}
            <Link href="/transactions/import" className="text-accent underline">import a statement</Link>.
          </p>
        </section>
      ) : (
        <>
          {warnings.size >= 2 && (
            <aside className="mb-6 rounded-xl border border-border bg-surface-2 p-4 text-sm" data-testid="support-offer">
              <p className="font-semibold">Would a free review help?</p>
              <p className="mt-1 text-muted">You can ask a support advisor to look at a summary of your finances and suggest next steps. You choose what to share and for how long.</p>
              <Link href="/settings/advisory" className="mt-2 inline-block font-medium text-accent hover:underline">Ask for a review</Link>
            </aside>
          )}
          <p className="mb-6 text-sm" data-testid="insights-summary">
            <span className="font-semibold">{insights.length} {insights.length === 1 ? "insight" : "insights"}</span>
            <span className="text-muted"> · about {formatMinor(atStake, base)} a month at stake (an estimate)</span>
          </p>
          {GROUPS.map((g) => {
            const list = insights.filter((i) => i.confidence === g.key);
            if (list.length === 0) return null;
            return (
              <section key={g.key} aria-labelledby={`group-${g.key}`} className="mb-8">
                <h2 id={`group-${g.key}`} className="font-semibold">{CONFIDENCE_LABEL[g.key]} <span className="font-normal text-muted">({list.length})</span></h2>
                <p className="mb-3 text-sm text-muted">{g.description}</p>
                <div className="grid gap-3">{list.map((i) => <InsightCard key={i.id} insight={i} />)}</div>
              </section>
            );
          })}
        </>
      )}
      <section aria-labelledby="how-h" className="mt-8 border-t border-border pt-6 text-sm text-muted">
        <h2 id="how-h" className="font-semibold text-text">How insights work</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>Every number is calculated by fixed rules from your transactions, budgets and income. Transfers between your own accounts are never counted as spending.</li>
          <li>Spending you mark as essential is never treated as something to cut, and a large amount alone is never called wasteful.</li>
          <li>
            {aiConfigured() && consented
              ? "AI may reword an insight to make it clearer. It only sees the numbers below, never your name, account names or transaction descriptions, and any wording with a number that does not match your data is discarded."
              : aiConfigured()
                ? "AI wording is off because you have not allowed AI insights."
                : "Insights use standard wording."}{" "}
            <Link href="/settings/privacy" className="text-accent underline">Privacy settings</Link>
          </li>
          <li>Insights are guidance, not financial advice.</li>
        </ul>
      </section>
    </>
  );
}
