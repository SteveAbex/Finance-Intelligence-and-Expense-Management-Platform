import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cx, PageHeader } from "@/components/ui";
import { loadAdvisoryReview, PURPOSE_LABEL, SCOPE_LABEL } from "@/lib/admin/advisory";
import { requireStaffArea } from "@/lib/auth/staff";
import { RATING_LABEL, type Rating } from "@/lib/domain/quarterly";
import { FIELD_LABEL } from "@/lib/domain/narrative";
import { NoteForm } from "../note-form";
import { Section, Table } from "../../shared";

export const metadata: Metadata = { title: "Review", robots: { index: false } };
export const dynamic = "force-dynamic";

const RATING_STYLE: Record<Rating, string> = { good: "bg-success-soft text-success", fair: "bg-surface-2 text-text", attention: "bg-danger-soft text-danger" };
const KIND: Record<string, string> = { income: "Income", expense: "Expense", refund: "Refund", transfer: "Transfer", savings_contribution: "To savings",
  investment: "Investment", debt_repayment: "Debt repayment", debt_drawdown: "Borrowed", adjustment: "Adjustment" };

export default async function AdvisoryReviewPage({ params }: PageProps<"/admin/advisory/[id]">) {
  await requireStaffArea("advisory");
  const { id } = await params;
  const review = await loadAdvisoryReview(id);
  if (!review) notFound();
  const { grant, quarterly: { assessment: a, quarter, fmt }, budgets, insights, notes, transactions } = review;
  const challenges = a.indicators.filter((i) => i.rating !== "good");
  const overBudgets = budgets.statuses.filter((s) => s.state !== "ok");

  return (
    <>
      <PageHeader title={`Financial review: ${grant.full_name || "Unnamed"}`}
        description={`${PURPOSE_LABEL[grant.purpose] ?? grant.purpose}. Shared: ${SCOPE_LABEL[grant.scope]}. Access ends ${new Date(grant.expires_at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Lagos" })}. This visit has been recorded.`}
        actions={<Link href="/admin/advisory" className="text-sm font-medium text-accent hover:underline">← All reviews</Link>} />

      <div className="grid gap-4">
        <Section title={`Summary, ${quarter.label.replace("-", " ")}${a.partial ? " to date" : ""}`} testId="review-summary">
          <ul className="list-disc space-y-1 pl-5 text-sm">{a.report.summary.map((l) => <li key={l}>{l}</li>)}</ul>
          <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {a.indicators.map((i) => (
              <div key={i.key} className="rounded-lg border border-border p-3">
                <div className="flex items-start justify-between gap-2"><p className="text-xs font-medium text-muted">{i.label}</p>
                  <span className={cx("rounded-full px-2 py-0.5 text-xs font-semibold", RATING_STYLE[i.rating])}>{RATING_LABEL[i.rating]}</span></div>
                <p className="tabular mt-1 font-semibold">{i.value}</p>
              </div>
            ))}
          </div>
        </Section>

        <Section title="Spending challenges" testId="review-challenges">
          {challenges.length === 0 && overBudgets.length === 0 ? <p className="text-sm text-muted">No indicator needs attention and no budget is near its limit.</p> : (
            <ul className="list-disc space-y-1 pl-5 text-sm">
              {challenges.map((i) => <li key={i.key}><span className="font-medium">{i.label}</span> ({RATING_LABEL[i.rating]}): {i.detail}</li>)}
              {overBudgets.map((s) => <li key={s.id}><span className="font-medium">{s.name} budget</span>: {fmt(s.spent)} of {fmt(s.limit)} spent this month ({Math.round(s.utilisation * 100)}%).</li>)}
            </ul>
          )}
          {a.report.observations.length > 0 && <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-muted">{a.report.observations.map((l) => <li key={l}>{l}</li>)}</ul>}
        </Section>

        <Section title="Possible leakages" testId="review-leakages">
          {insights.length === 0 ? <p className="text-sm text-muted">No findings.</p> : (
            <ul className="grid gap-3">
              {insights.slice(0, 8).map((i) => (
                <li key={i.id} className="rounded-lg border border-border p-3 text-sm">
                  <p className="font-medium">{i.narrative.title}</p>
                  <p className="mt-1"><span className="text-muted">{FIELD_LABEL.observation}: </span>{i.narrative.observation}</p>
                  <p className="mt-1"><span className="text-muted">{FIELD_LABEL.impact}: </span>{i.narrative.impact}</p>
                  <p className="mt-1"><span className="text-muted">{FIELD_LABEL.action}: </span>{i.narrative.action}</p>
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section title="Recommended improvement strategies" testId="review-strategies">
          <ul className="list-disc space-y-1 pl-5 text-sm">
            {[...a.report.adjustments, ...a.report.savingsStrategy, ...a.report.debt].map((l) => <li key={l}>{l}</li>)}
          </ul>
          <h3 className="mt-4 text-sm font-semibold">90-day plan</h3>
          {Object.entries(a.report.plan).map(([phase, steps]) => (
            <div key={phase} className="mt-2"><p className="text-xs font-semibold text-muted">{phase}</p>
              <ul className="mt-1 list-disc space-y-1 pl-5 text-sm">{steps.map((l) => <li key={l}>{l}</li>)}</ul></div>
          ))}
          <p className="mt-3 text-xs text-muted">Projections are estimates, not guaranteed outcomes.</p>
        </Section>

        {transactions && (
          <Section title="Transactions, last 90 days" description="Shared by the person. Up to 500 most recent." testId="review-transactions">
            <Table head={["Date", "Type", "Description", "Category", "Amount"]} numeric={[4]}
              rows={transactions.map((t) => [t.occurred_on, KIND[t.kind] ?? t.kind, t.description, t.category ?? "—", fmt(t.amount_minor)])} />
          </Section>
        )}

        <Section title="Your notes to this person">
          {notes.length > 0 && <ul className="mb-4 grid gap-2">{notes.map((n) => <li key={n.id} className="rounded-lg bg-surface-2 p-3 text-sm"><p className="whitespace-pre-wrap">{n.body}</p><p className="mt-1 text-xs text-muted">{new Date(n.created_at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Lagos" })}</p></li>)}</ul>}
          <NoteForm grantId={grant.id} />
        </Section>
      </div>
    </>
  );
}
