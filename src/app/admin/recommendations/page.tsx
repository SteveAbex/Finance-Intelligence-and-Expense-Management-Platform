import type { Metadata } from "next";
import { Alert, PageHeader } from "@/components/ui";
import { requireStaffArea } from "@/lib/auth/staff";
import { platformRecommendations } from "@/lib/domain/admin";
import { BehaviourFilterForm, loadBehaviour } from "../behaviour-data";
import { longDate } from "../shared";

export const metadata: Metadata = { title: "Recommendations" };

export default async function RecommendationsPage({ searchParams }: PageProps<"/admin/recommendations">) {
  const { supabase } = await requireStaffArea("recommendations");
  const { filters, currencies, behaviour } = await loadBehaviour(supabase, await searchParams);
  const recs = platformRecommendations(behaviour);
  return (
    <>
      <PageHeader title="Platform recommendations" description={`Financial education and support ideas from anonymised patterns, ${longDate(filters.from)} to ${longDate(filters.to)}. They describe groups, never individuals, and must not be used to target or exclude anyone.`} />
      <BehaviourFilterForm filters={filters} currencies={currencies} />
      {behaviour.suppressed ? (
        <Alert>Fewer than {behaviour.min_group} people who allow anonymous statistics match these filters, so no recommendations are made.</Alert>
      ) : recs.length === 0 ? (
        <Alert>No common challenge reaches its threshold for this group of {behaviour.cohort} people.</Alert>
      ) : (
        <>
          <p className="mb-3 text-sm text-muted">Based on {behaviour.cohort} people. Each recommendation shows the evidence it rests on.</p>
          <ol className="grid gap-4">
            {recs.map((r) => (
              <li key={r.key} className="rounded-xl border border-border bg-surface p-5" data-testid="platform-recommendation">
                <h2 className="font-semibold">{r.title}</h2>
                <dl className="mt-2 grid gap-2 text-sm sm:grid-cols-[9rem_1fr]">
                  <dt className="font-medium text-muted">Evidence</dt><dd>{r.evidence}</dd>
                  <dt className="font-medium text-muted">Suggested initiative</dt><dd>{r.initiative}</dd>
                  <dt className="font-medium text-muted">How to measure</dt><dd>{r.measure}</dd>
                </dl>
              </li>
            ))}
          </ol>
        </>
      )}
    </>
  );
}
