import type { Metadata } from "next";
import { Alert, PageHeader } from "@/components/ui";
import { requireStaffArea } from "@/lib/auth/staff";
import { LEAKAGE_LABEL } from "@/lib/domain/admin";
import { formatMinor } from "@/lib/money";
import { GOAL_TYPES, INCOME_FREQUENCIES } from "@/lib/reference";
import { BehaviourFilterForm, loadBehaviour } from "../behaviour-data";
import { CategoryChart, SavingsTrendChart } from "../charts";
import { longDate, num, pct, Section, Stat, Table } from "../shared";

export const metadata: Metadata = { title: "Spending patterns" };

export default async function BehaviourPage({ searchParams }: PageProps<"/admin/behaviour">) {
  const { supabase } = await requireStaffArea("behaviour");
  const { filters, currencies, behaviour: b } = await loadBehaviour(supabase, await searchParams);
  let cur = null;
  if (filters.currency) {
    const { data } = await supabase.from("currencies").select("code, name, symbol, minor_units").eq("code", filters.currency).single();
    cur = data;
  }
  const money = (m: number | null) => (m === null || !cur ? "—" : formatMinor(m, cur));

  return (
    <>
      <PageHeader title="Anonymised spending patterns" description={`${longDate(filters.from)} to ${longDate(filters.to)}. Only people who allowed anonymous statistics are included, and every figure covers at least 20 people.`} />
      <BehaviourFilterForm filters={filters} currencies={currencies} />
      {b.suppressed ? (
        <Alert>Fewer than {b.min_group} people who allow anonymous statistics match these filters, so nothing is shown. Widen the filters to see results.</Alert>
      ) : (
        <>
          <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="People in this group" value={num(b.cohort)} hint="Consenting, set up, matching the filters" testId="stat-cohort" />
            <Stat label="Median savings rate" value={pct(b.savings.median_rate)} hint={`${num(b.savings.users)} people with income`} testId="stat-savings" />
            <Stat label="Below their savings target" value={pct(b.savings.share_below_target)} hint={`Of ${num(b.savings.target_users)} with a target`} />
            <Stat label="Have recurring payments" value={pct(b.recurring.share_with_recurring)} />
          </div>

          <div className="mb-6 grid gap-4 lg:grid-cols-2">
            <CategoryChart data={b.categories} />
            <SavingsTrendChart data={b.months} />
          </div>
          {b.categories_hidden > 0 && <p className="-mt-4 mb-6 text-xs text-muted">{b.categories_hidden} less common categories are hidden because fewer than {b.min_group} people used them.</p>}

          {filters.currency ? (
            <Section title={`Monthly spending (${filters.currency})`} className="mb-6">
              <Table head={["Month", "Median spending per person", "People with income"]} numeric={[1, 2]}
                rows={b.months.map((m) => [new Date(m.month + "T00:00:00Z").toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }), money(m.median_expenses_minor), num(m.earners)])} />
            </Section>
          ) : <p className="mb-6 text-sm text-muted">Choose a currency to see amounts. Without one, only percentages are shown, because amounts in different currencies cannot be combined.</p>}

          <div className="mb-6 grid gap-4 lg:grid-cols-2">
            <Section title="Budget challenges" description="People who went over a budget in at least one month (budgets with 20 or more people)" testId="budget-challenges">
              <Table head={["Budget", "People with it", "Went over", "Share"]} numeric={[1, 2, 3]}
                rows={b.budgets.map((x) => [x.category, num(x.users), num(x.users_exceeding), pct(x.share_exceeding)])} />
            </Section>
            <Section title="Common leakage findings" description="Share of people with each finding raised in the period" testId="leakages">
              <Table head={["Finding", "People", "Share"]} numeric={[1, 2]}
                rows={b.leakages.map((l) => [LEAKAGE_LABEL[l.code] ?? l.code, num(l.users), pct(l.share_of_users)])} />
            </Section>
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <Section title="Savings by pay pattern">
              <Table head={["Paid", "People", "Median savings rate"]} numeric={[1, 2]}
                rows={b.savings.by_income_frequency.map((f) => [INCOME_FREQUENCIES.find((x) => x.value === f.frequency)?.label ?? f.frequency, num(f.users), pct(f.median_rate)])} />
            </Section>
            <Section title="Recurring expense patterns">
              <Table head={["Category", "People", "Share"]} numeric={[1, 2]} rows={b.recurring.categories.map((c) => [c.category, num(c.users), pct(c.share_of_users)])} />
            </Section>
            <Section title="Goal completion" testId="goals">
              {b.goals.overall
                ? <p className="mb-2 text-sm"><span className="tabular font-semibold">{pct(b.goals.overall.completion_rate)}</span> of {num(b.goals.overall.goals)} goals achieved
                    {b.goals.overall.due_completion_rate !== null && <>; {pct(b.goals.overall.due_completion_rate)} of those past their date</>}.</p>
                : <p className="mb-2 text-sm text-muted">Fewer than 20 people have goals in this group.</p>}
              <Table head={["Goal type", "People", "Completed"]} numeric={[1, 2]}
                rows={b.goals.by_type.map((g) => [GOAL_TYPES.find((x) => x.value === g.type)?.label ?? g.type, num(g.users), pct(g.completion_rate)])} />
            </Section>
          </div>
        </>
      )}
    </>
  );
}
