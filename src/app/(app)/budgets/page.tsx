import type { Metadata } from "next";
import Link from "next/link";
import { Card, PageHeader } from "@/components/ui";
import { addMonths, startOfMonth } from "@/lib/domain/dashboard";
import { loadBudgetStatuses, refreshBudgetAlerts } from "@/lib/ledger/budgets";
import { loadLedger } from "@/lib/ledger/server";
import { formatMinor, minorToInput } from "@/lib/money";
import { BudgetForm } from "./budget-form";
import { BudgetRow } from "./budget-row";

export const metadata: Metadata = { title: "Budgets" };

export default async function BudgetsPage({ searchParams }: PageProps<"/budgets">) {
  const sp = await searchParams;
  const { categories, today } = await loadLedger();
  const monthParam = typeof sp.month === "string" && /^\d{4}-\d{2}$/.test(sp.month) ? `${sp.month}-01` : undefined;
  const thisMonth = startOfMonth(today);
  const month = monthParam && monthParam <= thisMonth ? monthParam : thisMonth;
  if (month === thisMonth) await refreshBudgetAlerts();
  const { statuses, base, isCurrent } = await loadBudgetStatuses(month);
  const fmt = (m: number) => formatMinor(m, base);
  const spendCats = categories.filter((c) => c.applies_to === "expense" && !c.archived_at).map(({ id, name, parent_id }) => ({ id, name, parent_id }));
  const monthLabel = new Date(month + "T00:00:00Z").toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
  const prev = addMonths(month, -1).slice(0, 7);
  const next = addMonths(month, 1);

  return (
    <>
      <PageHeader title="Budgets" description="Monthly limits for all spending and for the categories you choose. Alerts appear on your dashboard." />
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2" aria-labelledby="month-h">
          <div className="mb-2 flex items-center justify-between gap-2">
            <Link href={`/budgets?month=${prev}`} className="text-sm font-medium text-accent hover:underline" aria-label="Previous month">← Previous</Link>
            <h2 id="month-h" className="font-semibold">{monthLabel}</h2>
            {next <= thisMonth ? <Link href={next === thisMonth ? "/budgets" : `/budgets?month=${next.slice(0, 7)}`} className="text-sm font-medium text-accent hover:underline" aria-label="Next month">Next →</Link> : <span className="w-16" />}
          </div>
          {statuses.length === 0 ? (
            <p className="py-6 text-sm text-muted">No budgets yet. Add an overall monthly limit, then limits for the categories you want to watch.</p>
          ) : (
            <ul className="divide-y divide-border">
              {statuses.map((s) => (
                <BudgetRow
                  key={s.id}
                  categories={spendCats}
                  b={{
                    id: s.id, name: s.name, categoryId: s.categoryId, spentText: fmt(s.spent), limitText: fmt(s.limit),
                    remainingText: fmt(Math.abs(s.remaining)), projectedText: fmt(s.projected), dailyText: fmt(s.dailyAllowance),
                    utilisation: s.utilisation, state: s.state, thresholdPct: s.thresholdPct, amountInput: minorToInput(s.limit, base.minor_units),
                    daysLeft: s.daysLeft, current: isCurrent,
                  }}
                />
              ))}
            </ul>
          )}
        </Card>
        <Card aria-labelledby="add-h">
          <h2 id="add-h" className="mb-3 font-semibold">Add a budget</h2>
          <BudgetForm categories={spendCats} />
          <p className="mt-3 text-xs text-muted">Amounts are in {base.code}. Category budgets include their subcategories. Refunds reduce spending; transfers and savings do not count.</p>
        </Card>
      </div>
    </>
  );
}
