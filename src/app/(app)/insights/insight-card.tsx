import { cx } from "@/components/ui";
import { SubmitButton } from "@/components/ui/submit-button";
import { CONFIDENCE_LABEL } from "@/lib/domain/insights";
import { FIELD_LABEL, NARRATIVE_FIELDS } from "@/lib/domain/narrative";
import type { StoredInsight } from "@/lib/ledger/insights";
import { insightFeedbackAction } from "./actions";

const BADGE: Record<StoredInsight["confidence"], string> = {
  confirmed: "bg-accent-soft text-accent-strong dark:text-accent",
  needs_confirmation: "bg-surface-2 text-text",
  potential: "bg-surface-2 text-muted",
};

function Op({ id, op, children, variant = "secondary" }: { id: string; op: string; children: React.ReactNode; variant?: "primary" | "secondary" | "ghost" }) {
  return (
    <form action={insightFeedbackAction}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="op" value={op} />
      <SubmitButton variant={variant} pendingText="Saving…" className="min-h-10 px-3">{children}</SubmitButton>
    </form>
  );
}

export function InsightCard({ insight, compact = false }: { insight: StoredInsight; compact?: boolean }) {
  const n = insight.narrative;
  const headingId = `insight-${insight.id}`;
  return (
    <article aria-labelledby={headingId} data-testid={`insight-${insight.code}`} className="rounded-xl border border-border bg-surface p-4 sm:p-5">
      <div className="flex flex-wrap items-center gap-2">
        <span className={cx("rounded-full px-2 py-0.5 text-xs font-semibold", BADGE[insight.confidence])}>{CONFIDENCE_LABEL[insight.confidence]}</span>
        {insight.status === "acted" && <span className="rounded-full bg-surface-2 px-2 py-0.5 text-xs font-medium text-muted">You said you are acting on this</span>}
        {insight.narrative_source === "ai" && <span className="text-xs text-muted" title="The wording was written by AI from the numbers above; every number was checked against your data.">Worded by AI</span>}
      </div>
      <h3 id={headingId} className="mt-2 font-semibold">{n.title}</h3>
      <p className="mt-1 text-sm">{n.observation}</p>
      {compact ? (
        <p className="mt-2 text-sm"><span className="font-medium">Suggested action: </span>{n.action}</p>
      ) : (
        <>
          <dl className="mt-3 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
            {NARRATIVE_FIELDS.filter((k) => k !== "observation").map((k) => (
              <div key={k}>
                <dt className="text-xs font-medium text-muted">{FIELD_LABEL[k]}</dt>
                <dd>{n[k]}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            {insight.code === "forgotten_subscription" && <Op id={insight.id} op="still_needed" variant="primary">I still use this</Op>}
            {insight.status !== "acted" && <Op id={insight.id} op="acted">I&apos;ll do this</Op>}
            <Op id={insight.id} op="dismiss" variant="ghost">Dismiss</Op>
            <span className="ml-auto flex items-center gap-1 text-xs text-muted">
              {insight.feedback ? (
                <span>Thanks for the feedback.</span>
              ) : (
                <>
                  <span>Helpful?</span>
                  <Op id={insight.id} op="useful" variant="ghost">Yes</Op>
                  <Op id={insight.id} op="not_useful" variant="ghost">No</Op>
                </>
              )}
            </span>
          </div>
        </>
      )}
    </article>
  );
}
