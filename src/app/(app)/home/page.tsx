import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Alert, Card, cx } from "@/components/ui";
import { SubmitButton } from "@/components/ui/submit-button";
import { loadGoals, refreshBudgetAlerts, syncGoalAchievements } from "@/lib/ledger/budgets";
import { loadDashboard } from "@/lib/ledger/dashboard";
import { refreshInsights } from "@/lib/ledger/insights";
import { InsightCard } from "../insights/insight-card";
import { loadLedger } from "@/lib/ledger/server";
import { formatMinor, type CurrencyInfo } from "@/lib/money";
import { WALLET_TYPES } from "@/lib/reference";
import { dismissAlertAction } from "./actions";
import { pct } from "@/lib/domain/dashboard";
import { BarList, CategoryDonut, IncomeExpenseChart, SavingsGrowthChart, TrendChart } from "./charts";
import { LiveRefresh } from "./live";
import { PeriodPicker } from "./period-picker";

export const metadata: Metadata = { title: "Dashboard" };

const NOTICES: Record<string, string> = {
  welcome: "Your account is set up.",
  "password-updated": "Your password has been updated.",
};

function param(sp: Record<string, string | string[] | undefined>, k: string) {
  const v = sp[k];
  return typeof v === "string" ? v : undefined;
}

function Change({ value, goodWhenUp }: { value: number | null; goodWhenUp: boolean }) {
  if (value === null) return <span className="text-xs text-muted">No earlier figure to compare</span>;
  const up = value > 0;
  const good = value === 0 ? null : up === goodWhenUp;
  return (
    <span className={cx("text-xs font-medium", good === true && "text-success", good === false && "text-danger", good === null && "text-muted")}>
      {value === 0 ? "No change" : `${up ? "▲" : "▼"} ${Math.abs(value * 100).toFixed(1)}%`} <span className="font-normal text-muted">vs previous period</span>
    </span>
  );
}

function Stat({ label, value, children, testId }: { label: string; value: string; children?: React.ReactNode; testId: string }) {
  return (
    <div className="rounded-xl border border-border bg-surface p-4" data-testid={testId}>
      <p className="text-xs font-medium text-muted">{label}</p>
      <p className="tabular mt-1 text-xl font-semibold tracking-tight sm:text-2xl">{value}</p>
      <div className="mt-1 min-h-4">{children}</div>
    </div>
  );
}

export default async function DashboardPage({ searchParams }: PageProps<"/home">) {
  const sp = await searchParams;
  const { profile, supabase, workspace, today } = await loadLedger();
  // Post any recurring transactions that have fallen due before computing figures.
  await supabase.rpc("run_due_recurring", { as_of: today });
  await refreshBudgetAlerts();
  const goals = await loadGoals();
  await syncGoalAchievements(goals);
  const insights = await refreshInsights();
  const activeGoals = goals.filter((g) => g.status === "active" || g.status === "achieved").slice(0, 4);
  const d = await loadDashboard({ period: param(sp, "period"), from: param(sp, "from"), to: param(sp, "to"), wallet: param(sp, "wallet") });
  const cur: CurrencyInfo = d.base;
  const money = (m: number) => formatMinor(m, cur);
  const notice = NOTICES[param(sp, "notice") ?? ""];
  const first = profile.full_name.split(" ")[0];

  const [{ data: wallets }, { data: balances }, { data: alerts }, { data: recent }] = await Promise.all([
    supabase.from("wallets").select("id, name, type, currency").eq("workspace_id", workspace.id).is("archived_at", null).order("created_at"),
    supabase.from("wallet_balances").select("wallet_id, balance_minor").eq("workspace_id", workspace.id),
    supabase.from("alerts").select("id, kind, title, body, created_at").eq("workspace_id", workspace.id).is("read_at", null).order("created_at", { ascending: false }).limit(5),
    supabase.from("transactions").select("id, kind, occurred_on, description, original_amount_minor, original_currency").eq("workspace_id", workspace.id).is("deleted_at", null).order("occurred_on", { ascending: false }).order("created_at", { ascending: false }).limit(5),
  ]);
  const curMap = new Map(d.currencies.map((c) => [c.code, c]));
  const balanceOf = new Map((balances ?? []).map((b) => [b.wallet_id, Number(b.balance_minor ?? 0)]));
  const typeLabel = new Map<string, string>(WALLET_TYPES.map((t) => [t.value, t.label]));
  const t = d.current;

  return (
    <>
      <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{first ? `Hello, ${first}` : "Dashboard"}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-x-3 text-sm text-muted">
            <span data-testid="period-label">{d.period.label}</span>
            <LiveRefresh workspaceId={d.workspaceId} />
          </p>
        </div>
        <Suspense>
          <PeriodPicker preset={d.period.preset} from={d.period.from} to={d.period.to} wallet={d.walletFilter} wallets={d.wallets} />
        </Suspense>
      </div>
      {notice && <div className="mb-6"><Alert tone="success">{notice}</Alert></div>}
      {alerts && alerts.length > 0 && (
        <section aria-labelledby="alerts-h" className="mb-6 rounded-xl border border-border bg-surface p-4">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h2 id="alerts-h" className="font-semibold">Alerts</h2>
            {alerts.length > 1 && (
              <form action={dismissAlertAction}><input type="hidden" name="id" value="all" />
                <SubmitButton variant="ghost" className="min-h-9 px-2 text-xs" pendingText="…">Dismiss all</SubmitButton></form>
            )}
          </div>
          <ul className="divide-y divide-border">
            {alerts.map((a) => (
              <li key={a.id} className="flex items-start justify-between gap-3 py-2" data-testid="alert">
                <div className="flex gap-2">
                  <span aria-hidden className={cx("mt-0.5 font-bold", a.kind === "budget_exceeded" ? "text-danger" : a.kind === "goal_achieved" ? "text-success" : "text-[var(--series-4)]")}>
                    {a.kind === "goal_achieved" ? "✓" : "!"}
                  </span>
                  <div>
                    <p className="text-sm font-medium">{a.title}</p>
                    <p className="text-xs text-muted">{a.body}</p>
                  </div>
                </div>
                <form action={dismissAlertAction}><input type="hidden" name="id" value={a.id} />
                  <SubmitButton variant="ghost" className="min-h-9 px-2 text-xs" pendingText="…" aria-label={`Dismiss: ${a.title}`}>Dismiss</SubmitButton></form>
              </li>
            ))}
          </ul>
          <Link href="/budgets" className="mt-1 inline-block text-xs font-medium text-accent hover:underline">View budgets</Link>
        </section>
      )}
      {!d.hasData && (
        <div className="mb-6">
          <Alert tone="info">
            No transactions in this view yet. <Link className="font-medium underline" href="/transactions/new">Add a transaction</Link> or <Link className="font-medium underline" href="/transactions/import">import a statement</Link> and the dashboard fills in automatically.
          </Alert>
        </div>
      )}

      {insights.length > 0 && (
        <section aria-labelledby="insights-h" className="mb-6">
          <div className="mb-3 flex items-center justify-between">
            <h2 id="insights-h" className="font-semibold">Top insights</h2>
            <Link href="/insights" className="text-sm font-medium text-accent hover:underline">See all {insights.length}</Link>
          </div>
          <div className="grid gap-3 lg:grid-cols-3">{insights.slice(0, 3).map((i) => <InsightCard key={i.id} insight={i} compact />)}</div>
        </section>
      )}

      <section aria-label="Financial overview" className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Total income" value={money(t.income)} testId="stat-income"><Change value={d.change.income} goodWhenUp /></Stat>
        <Stat label="Total expenses" value={money(t.expenses)} testId="stat-expenses"><Change value={d.change.expenses} goodWhenUp={false} /></Stat>
        <Stat label="Net cash flow" value={money(t.netCashFlow)} testId="stat-net"><Change value={d.change.netCashFlow} goodWhenUp /></Stat>
        <Stat label="Savings rate" value={t.savingsRate === null ? "—" : pct(t.savingsRate)} testId="stat-savings-rate">
          <span className="text-xs text-muted">{t.savingsRate === null ? "Needs income in this period" : `${money(t.savingsContributions + t.investments - t.savingsWithdrawals)} saved or invested`}</span>
        </Stat>
        <Stat label="Available balance" value={money(d.position.available)} testId="stat-available">
          <span className="text-xs text-muted">Cash, bank and digital wallets today</span>
        </Stat>
        <Stat label="Total savings" value={money(d.position.savings)} testId="stat-savings">
          <span className="text-xs text-muted">Savings and investment accounts</span>
        </Stat>
        <Stat label="Total debt" value={money(d.position.debt)} testId="stat-debt">
          <span className="text-xs text-muted">Loans and credit cards owed</span>
        </Stat>
        <Stat label="Budget used" value={d.budget?.utilisation != null ? pct(d.budget.utilisation) : "—"} testId="stat-budget">
          {d.budget ? (
            <>
              <div className="mb-1 h-1.5 rounded-full bg-surface-2" aria-hidden>
                <div className={cx("h-full rounded-full", (d.budget.utilisation ?? 0) > 1 ? "bg-danger" : (d.budget.utilisation ?? 0) > 0.8 ? "bg-[var(--series-4)]" : "bg-accent")} style={{ width: `${Math.min(100, (d.budget.utilisation ?? 0) * 100)}%` }} />
              </div>
              <span className="text-xs text-muted">{money(d.budget.used)} of {money(d.budget.amount)}{d.budget.prorated ? " (prorated)" : ""}</span>
            </>
          ) : (
            <Link href="/budgets" className="text-xs text-accent underline">Set a monthly budget</Link>
          )}
        </Stat>
      </section>
      {d.position.unconverted.length > 0 && (
        <p className="-mt-3 mb-6 text-xs text-muted">Not included in balances (no exchange rate to {cur.code} yet): {d.position.unconverted.join(", ")}.</p>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <IncomeExpenseChart data={d.periodSeries} cur={cur} title="Income versus expenses" description={`${d.period.label}, by ${d.period.bucket}`} />
        <CategoryDonut slices={d.byCategory} cur={cur} />
        <TrendChart data={d.monthlyTrend} cur={cur} />
        <SavingsGrowthChart data={d.savingsGrowth} cur={cur} />
        <BarList title="Essential versus discretionary" description="Uses each category's setting unless a transaction says otherwise" slices={d.byEssential} cur={cur} />
        <BarList title="Fixed versus variable" slices={d.byFixed} cur={cur} />
        <BarList title="Spending by payment method" description="Before refunds" slices={d.byMethod} cur={cur} />

        <Card aria-labelledby="accounts-h">
          <div className="mb-3 flex items-center justify-between">
            <h2 id="accounts-h" className="font-semibold">Accounts</h2>
            <Link href="/settings/wallets" className="text-sm font-medium text-accent hover:underline">Manage</Link>
          </div>
          {wallets && wallets.length > 0 ? (
            <ul className="divide-y divide-border">
              {wallets.map((w) => {
                const c = curMap.get(w.currency);
                const bal = balanceOf.get(w.id) ?? 0;
                const liability = w.type === "loan" || w.type === "credit_card";
                return (
                  <li key={w.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div>
                      <p className="text-sm font-medium">{w.name}</p>
                      <p className="text-xs text-muted">{typeLabel.get(w.type)}{liability ? " · amount owed" : ""}</p>
                    </div>
                    <p className="tabular text-sm font-semibold" data-testid={`balance-${w.name}`}>{c ? formatMinor(bal, c) : bal}</p>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-sm text-muted">No accounts yet. <Link className="text-accent underline" href="/settings/wallets">Add one</Link>.</p>
          )}
        </Card>

        <Card aria-labelledby="recent-h">
          <div className="mb-3 flex items-center justify-between">
            <h2 id="recent-h" className="font-semibold">Recent transactions</h2>
            <Link href="/transactions/new" className="text-sm font-medium text-accent hover:underline">Add</Link>
          </div>
          {recent && recent.length > 0 ? (
            <ul className="divide-y divide-border">
              {recent.map((r) => {
                const c = curMap.get(r.original_currency);
                const sign = r.kind === "expense" ? "−" : r.kind === "income" || r.kind === "refund" ? "+" : "";
                return (
                  <li key={r.id}>
                    <Link href={`/transactions/${r.id}`} className="flex items-center justify-between gap-3 py-2.5 hover:text-accent">
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium">{r.description}</span>
                        <span className="block text-xs text-muted">{new Date(r.occurred_on + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" })}</span>
                      </span>
                      <span className="tabular shrink-0 text-sm font-semibold">{sign}{c ? formatMinor(r.original_amount_minor, c) : r.original_amount_minor}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-sm text-muted">Nothing recorded yet.</p>
          )}
          <Link href="/transactions" className="mt-3 inline-block text-sm font-medium text-accent hover:underline">See all transactions</Link>
        </Card>

        <Card aria-labelledby="goals-h">
          <div className="mb-3 flex items-center justify-between">
            <h2 id="goals-h" className="font-semibold">Goals</h2>
            <Link href="/goals" className="text-sm font-medium text-accent hover:underline">Manage</Link>
          </div>
          {activeGoals.length > 0 ? (
            <ul className="flex flex-col gap-4">
              {activeGoals.map((g) => (
                <li key={g.id}>
                  <div className="flex items-baseline justify-between gap-2 text-sm">
                    <span className="font-medium">{g.name}</span>
                    <span className="tabular text-muted">{formatMinor(g.progress.current, g.cur)} of {formatMinor(Number(g.target_minor), g.cur)}</span>
                  </div>
                  <div className="mt-1.5 h-2 rounded-full bg-surface-2" aria-hidden>
                    <div className={cx("h-full rounded-full", g.progress.achieved ? "bg-success" : "bg-accent")} style={{ width: `${g.progress.progress * 100}%` }} />
                  </div>
                  <p className="mt-1 text-xs text-muted">
                    {pct(g.progress.progress)}
                    {g.progress.achieved ? " · reached" : g.progress.recommended !== null ? ` · ${formatMinor(g.progress.recommended, g.cur)} ${g.progress.frequency === "weekly" ? "a week" : "a month"} to finish on time` : ""}
                    {g.progress.onTrack === false && !g.progress.achieved ? " · behind" : ""}
                  </p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted">No goals yet. <Link className="text-accent underline" href="/goals">Add a goal</Link>.</p>
          )}
        </Card>
      </div>
    </>
  );
}
