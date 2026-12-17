import type { Metadata } from "next";
import Link from "next/link";
import { Card, cx, PageHeader } from "@/components/ui";
import { fyQuarter } from "@/lib/domain/notify";
import { RATING_LABEL, REPORT_SECTIONS, type Rating } from "@/lib/domain/quarterly";
import { addDays } from "@/lib/domain/transactions";
import { loadQuarterlyAssessment } from "@/lib/ledger/reports";
import { loadLedger } from "@/lib/ledger/server";

export const metadata: Metadata = { title: "Quarterly report" };

const RATING_STYLE: Record<Rating, string> = {
  good: "bg-success-soft text-success",
  fair: "bg-surface-2 text-text",
  attention: "bg-danger-soft text-danger",
};

const pct = (r: number | null) => (r === null ? "—" : `${Math.round(r * 100)}%`);

export default async function ReportsPage({ searchParams }: PageProps<"/reports">) {
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q : undefined;
  const { profile } = await loadLedger();
  const { assessment: a, quarter, previous, current, fmt } = await loadQuarterlyAssessment(q);
  const fy = profile.fy_start_month ?? 1;
  const next = fyQuarter(addDays(quarter.end, 1), fy);
  const label = quarter.label.replace("-", " ");

  return (
    <>
      <PageHeader
        title="Quarterly financial health report"
        description={`${label}: ${new Date(quarter.start + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" })} to ${new Date(quarter.end + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}${a.partial ? " (quarter to date)" : ""}. Compared with ${previous.label.replace("-", " ")}.`}
        actions={
          <div className="flex gap-2">
            <a className="inline-flex min-h-11 items-center rounded-lg border border-border bg-surface px-4 text-sm font-semibold hover:bg-surface-2" href={`/api/reports/quarterly?q=${quarter.label}&format=pdf`}>Download PDF</a>
            <a className="inline-flex min-h-11 items-center rounded-lg border border-border bg-surface px-4 text-sm font-semibold hover:bg-surface-2" href={`/api/reports/quarterly?q=${quarter.label}&format=xlsx`}>Download Excel</a>
          </div>
        }
      />
      <nav aria-label="Quarter" className="mb-6 flex items-center justify-between text-sm">
        <Link className="font-medium text-accent hover:underline" href={`/reports?q=${previous.label}`}>← {previous.label.replace("-", " ")}</Link>
        {quarter.start < current.start ? <Link className="font-medium text-accent hover:underline" href={`/reports?q=${next.label}`}>{next.label.replace("-", " ")}{next.start === current.start ? " (so far)" : ""} →</Link> : <span />}
      </nav>

      <section aria-labelledby="ind-h" className="mb-8">
        <h2 id="ind-h" className="mb-1 font-semibold">Health indicators</h2>
        <p className="mb-3 text-sm text-muted" data-testid="healthy-count">{a.healthy} of {a.indicators.length} healthy</p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {a.indicators.map((i) => (
            <div key={i.key} className="rounded-xl border border-border bg-surface p-4" data-testid={`indicator-${i.key}`}>
              <div className="flex items-start justify-between gap-2">
                <p className="text-xs font-medium text-muted">{i.label}</p>
                <span className={cx("rounded-full px-2 py-0.5 text-xs font-semibold", RATING_STYLE[i.rating])}>{RATING_LABEL[i.rating]}</span>
              </div>
              <p className="tabular mt-1 text-lg font-semibold">{i.value}</p>
              <p className="mt-1 text-xs text-muted">{i.detail}</p>
            </div>
          ))}
        </div>
      </section>

      <div className="mb-8 grid gap-4 lg:grid-cols-2">
        <Card aria-labelledby="cmp-h">
          <h2 id="cmp-h" className="mb-3 font-semibold">This quarter versus the last</h2>
          <table className="w-full text-sm" data-testid="comparison">
            <thead className="text-left text-xs text-muted"><tr><th className="py-1 font-medium">Measure</th><th className="py-1 text-right font-medium">{label}</th><th className="py-1 text-right font-medium">{previous.label.replace("-", " ")}</th><th className="py-1 text-right font-medium">Change</th></tr></thead>
            <tbody className="tabular divide-y divide-border">
              {a.comparisons.map((c) => <tr key={c.label}><td className="py-1.5">{c.label}</td><td className="py-1.5 text-right">{c.current}</td><td className="py-1.5 text-right">{c.previous}</td><td className="py-1.5 text-right">{c.change}</td></tr>)}
            </tbody>
          </table>
        </Card>
        <Card aria-labelledby="months-h">
          <h2 id="months-h" className="mb-3 font-semibold">Month by month</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-sm" data-testid="months">
              <thead className="text-left text-xs text-muted"><tr><th className="py-1 font-medium">Month</th><th className="py-1 text-right font-medium">Income</th><th className="py-1 text-right font-medium">Expenses</th><th className="py-1 text-right font-medium">Savings rate</th><th className="py-1 text-right font-medium">Budget</th></tr></thead>
              <tbody className="tabular divide-y divide-border">
                {a.months.map((m) => (
                  <tr key={m.month}><td className="py-1.5">{m.label}</td><td className="py-1.5 text-right">{fmt(m.income)}</td><td className="py-1.5 text-right">{fmt(m.expenses)}</td><td className="py-1.5 text-right">{pct(m.savingsRate)}</td>
                    <td className="py-1.5 text-right">{m.withinBudget === null ? "—" : m.withinBudget ? "Within" : "Over"}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>

      {a.categories.length > 0 && (
        <Card aria-labelledby="cat-h" className="mb-8">
          <h2 id="cat-h" className="mb-3 font-semibold">Spending categories over time</h2>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm" data-testid="categories">
              <thead className="text-left text-xs text-muted"><tr><th className="py-1 font-medium">Category</th>{a.months.map((m) => <th key={m.month} className="py-1 text-right font-medium">{m.label.split(" ")[0]}</th>)}<th className="py-1 text-right font-medium">Quarter</th><th className="py-1 text-right font-medium">{previous.label.replace("-", " ")}</th><th className="py-1 text-right font-medium">Change</th></tr></thead>
              <tbody className="tabular divide-y divide-border">
                {a.categories.map((c) => (
                  <tr key={c.name}><td className="py-1.5">{c.name}</td>{c.months.map((v, i) => <td key={i} className="py-1.5 text-right">{fmt(v)}</td>)}<td className="py-1.5 text-right font-medium">{fmt(c.quarter)}</td><td className="py-1.5 text-right">{fmt(c.previous)}</td><td className="py-1.5 text-right">{c.change === null ? "—" : `${c.change >= 0 ? "+" : "−"}${Math.round(Math.abs(c.change) * 100)}%`}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Card aria-labelledby="report-h">
        <h2 id="report-h" className="mb-1 font-semibold">Financial improvement report</h2>
        <p className="mb-4 text-xs text-muted">Figures come from your own records. Projections are estimates, not guarantees. This is guidance, not financial advice.</p>
        <div className="grid gap-5">
          {REPORT_SECTIONS.map(([key, title]) => {
            const v = a.report[key];
            return (
              <section key={key} aria-label={title}>
                <h3 className="text-sm font-semibold">{title}</h3>
                {Array.isArray(v) ? (
                  <ul className="mt-1 list-disc space-y-1 pl-5 text-sm">{v.map((l, i) => <li key={i}>{l}</li>)}</ul>
                ) : (
                  <div className="mt-1 grid gap-3 sm:grid-cols-3">
                    {Object.entries(v).map(([phase, steps]) => (
                      <div key={phase} className="rounded-lg border border-border p-3 text-sm">
                        <p className="font-medium">{phase}</p>
                        <ul className="mt-1 list-disc space-y-1 pl-5">{(steps as string[]).map((s, i) => <li key={i}>{s}</li>)}</ul>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      </Card>
    </>
  );
}
