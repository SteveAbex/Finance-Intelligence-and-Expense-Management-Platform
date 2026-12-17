"use client";

import { useId, type ReactNode } from "react";
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, ComposedChart, Legend, Line, Pie, PieChart,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { pct } from "@/lib/domain/dashboard";
import { formatMinor, type CurrencyInfo } from "@/lib/money";

type Point = { key: string; label: string; income?: number; expenses?: number; net?: number; saved?: number };
export type SliceView = { key: string; label: string; amount: number; share: number; color?: number };

const S = (n: number) => `var(--series-${n})`;
const INCOME = S(1);
const EXPENSES = S(2);
const NET = S(7);
const SAVED = S(3);

function compact(minor: number, cur: CurrencyInfo) {
  const major = minor / 10 ** cur.minor_units;
  return `${cur.symbol ?? ""}${new Intl.NumberFormat("en-NG", { notation: "compact", maximumFractionDigits: 1 }).format(major)}`;
}

function TooltipBox({ active, payload, label, cur }: { active?: boolean; payload?: { name?: string; value?: number; color?: string; dataKey?: string }[]; label?: string; cur: CurrencyInfo }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-border bg-surface px-3 py-2 text-xs shadow-lg">
      <p className="mb-1 font-semibold">{label}</p>
      {payload.map((p) => (
        <p key={String(p.dataKey)} className="flex items-center gap-2">
          <span aria-hidden className="inline-block size-2.5 rounded-sm" style={{ background: p.color }} />
          <span className="text-muted">{p.name}</span>
          <span className="tabular ml-auto font-medium">{formatMinor(Math.round(p.value ?? 0), cur)}</span>
        </p>
      ))}
    </div>
  );
}

/** Chart frame: title, the chart, and a data table for screen readers and anyone who prefers numbers. */
export function ChartCard({ title, description, children, table }: { title: string; description?: string; children: ReactNode; table: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="rounded-xl border border-border bg-surface p-4 sm:p-5">
      <h2 id={id} className="font-semibold">{title}</h2>
      {description && <p className="mt-0.5 text-xs text-muted">{description}</p>}
      <div className="mt-3">{children}</div>
      <details className="mt-2 text-sm">
        <summary className="cursor-pointer text-xs font-medium text-muted hover:text-text">View as table</summary>
        <div className="mt-2 max-h-72 overflow-auto">{table}</div>
      </details>
    </section>
  );
}

function SeriesTable({ data, cols, cur }: { data: Point[]; cols: { key: keyof Point; label: string }[]; cur: CurrencyInfo }) {
  return (
    <table className="w-full text-left text-xs">
      <thead className="text-muted"><tr><th className="py-1 pr-2 font-medium">Period</th>{cols.map((c) => <th key={c.key} className="py-1 pr-2 text-right font-medium">{c.label}</th>)}</tr></thead>
      <tbody className="divide-y divide-border">
        {data.map((d) => (
          <tr key={d.key}><td className="py-1 pr-2">{d.label}</td>{cols.map((c) => <td key={c.key} className="tabular py-1 pr-2 text-right">{formatMinor(Number(d[c.key] ?? 0), cur)}</td>)}</tr>
        ))}
      </tbody>
    </table>
  );
}

const axisProps = { tick: { fontSize: 11, fill: "var(--muted)" }, tickLine: false, axisLine: false } as const;

function LegendText(value: string) {
  return <span className="text-xs text-text">{value}</span>;
}

export function IncomeExpenseChart({ data, cur, title, description }: { data: Point[]; cur: CurrencyInfo; title: string; description?: string }) {
  return (
    <ChartCard title={title} description={description} table={<SeriesTable data={data} cur={cur} cols={[{ key: "income", label: "Income" }, { key: "expenses", label: "Expenses" }, { key: "net", label: "Net cash flow" }]} />}>
      <div className="h-64" role="img" aria-label={`${title}. Bar chart of income and expenses; use View as table for the figures.`}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} barGap={2} barCategoryGap="20%" margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--grid)" />
            <XAxis dataKey="label" {...axisProps} minTickGap={12} />
            <YAxis {...axisProps} width={56} tickFormatter={(v: number) => compact(v, cur)} />
            <Tooltip cursor={{ fill: "var(--surface-2)" }} content={<TooltipBox cur={cur} />} />
            <Legend iconType="square" iconSize={10} formatter={LegendText} itemSorter={null} />
            <Bar dataKey="income" name="Income" fill={INCOME} radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false} />
            <Bar dataKey="expenses" name="Expenses" fill={EXPENSES} radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </ChartCard>
  );
}

export function TrendChart({ data, cur }: { data: Point[]; cur: CurrencyInfo }) {
  return (
    <ChartCard title="Monthly trend" description="Income, spending and net cash flow over 12 months" table={<SeriesTable data={data} cur={cur} cols={[{ key: "income", label: "Income" }, { key: "expenses", label: "Expenses" }, { key: "net", label: "Net cash flow" }]} />}>
      <div className="h-64" role="img" aria-label="Monthly trend of income, expenses and net cash flow over 12 months; use View as table for the figures.">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} barGap={2} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--grid)" />
            <XAxis dataKey="label" {...axisProps} />
            <YAxis {...axisProps} width={56} tickFormatter={(v: number) => compact(v, cur)} />
            <Tooltip cursor={{ fill: "var(--surface-2)" }} content={<TooltipBox cur={cur} />} />
            <Legend iconType="square" iconSize={10} formatter={LegendText} itemSorter={null} />
            <Bar dataKey="income" name="Income" fill={INCOME} radius={[4, 4, 0, 0]} maxBarSize={18} isAnimationActive={false} />
            <Bar dataKey="expenses" name="Expenses" fill={EXPENSES} radius={[4, 4, 0, 0]} maxBarSize={18} isAnimationActive={false} />
            <Line dataKey="net" name="Net cash flow" stroke={NET} strokeWidth={2} dot={{ r: 3, strokeWidth: 0, fill: NET }} isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </ChartCard>
  );
}

export function SavingsGrowthChart({ data, cur }: { data: Point[]; cur: CurrencyInfo }) {
  const gid = useId().replace(/:/g, "");
  return (
    <ChartCard title="Savings growth" description="Savings and investment account balances at each month end" table={<SeriesTable data={data} cur={cur} cols={[{ key: "saved", label: "Total saved" }]} />}>
      <div className="h-56" role="img" aria-label="Savings growth by month; use View as table for the figures.">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
            <defs>
              <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={SAVED} stopOpacity={0.35} />
                <stop offset="100%" stopColor={SAVED} stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} stroke="var(--grid)" />
            <XAxis dataKey="label" {...axisProps} />
            <YAxis {...axisProps} width={56} tickFormatter={(v: number) => compact(v, cur)} />
            <Tooltip content={<TooltipBox cur={cur} />} />
            <Area dataKey="saved" name="Total saved" stroke={SAVED} strokeWidth={2} fill={`url(#${gid})`} dot={{ r: 3, strokeWidth: 0, fill: SAVED }} isAnimationActive={false} />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </ChartCard>
  );
}

function SliceTable({ slices, cur }: { slices: SliceView[]; cur: CurrencyInfo }) {
  return (
    <table className="w-full text-left text-xs">
      <thead className="text-muted"><tr><th className="py-1 pr-2 font-medium">Item</th><th className="py-1 pr-2 text-right font-medium">Amount</th><th className="py-1 text-right font-medium">Share</th></tr></thead>
      <tbody className="divide-y divide-border">
        {slices.map((s) => <tr key={s.key}><td className="py-1 pr-2">{s.label}</td><td className="tabular py-1 pr-2 text-right">{formatMinor(s.amount, cur)}</td><td className="tabular py-1 text-right">{pct(s.share)}</td></tr>)}
      </tbody>
    </table>
  );
}


/** Donut with a direct-labelled legend list (amount and share), colours in fixed slot order. */
export function CategoryDonut({ slices, cur }: { slices: SliceView[]; cur: CurrencyInfo }) {
  const total = slices.reduce((a, s) => a + s.amount, 0);
  return (
    <ChartCard title="Spending by category" description="Subcategories are included in their parent" table={<SliceTable slices={slices} cur={cur} />}>
      {slices.length === 0 ? <Empty /> : (
        <div className="grid items-center gap-4 sm:grid-cols-[10rem_1fr]">
          <div className="relative mx-auto size-40" role="img" aria-label="Donut chart of spending by category; amounts are listed beside it.">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={slices} dataKey="amount" nameKey="label" innerRadius="62%" outerRadius="100%" paddingAngle={slices.length > 1 ? 1.5 : 0} stroke="var(--surface)" strokeWidth={2} isAnimationActive={false}>
                  {slices.map((s, i) => <Cell key={s.key} fill={S(i + 1)} />)}
                </Pie>
                <Tooltip content={({ active, payload }) => active && payload?.length ? (
                  <div className="rounded-lg border border-border bg-surface px-3 py-2 text-xs shadow-lg">
                    <p className="font-semibold">{String(payload[0].name)}</p>
                    <p className="tabular">{formatMinor(Number(payload[0].value), cur)}</p>
                  </div>
                ) : null} />
              </PieChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="text-[11px] text-muted">Total</span>
              <span className="tabular text-sm font-semibold">{compact(total, cur)}</span>
            </div>
          </div>
          <ul className="flex flex-col gap-1.5 text-sm">
            {slices.map((s, i) => (
              <li key={s.key} className="flex items-center gap-2">
                <span aria-hidden className="inline-block size-3 shrink-0 rounded-sm" style={{ background: S(i + 1) }} />
                <span className="min-w-0 flex-1 truncate">{s.label}</span>
                <span className="tabular text-muted">{pct(s.share)}</span>
                <span className="tabular w-28 text-right font-medium">{formatMinor(s.amount, cur)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </ChartCard>
  );
}

/** Horizontal bars in plain HTML: label, bar, amount and share are all visible text. */
export function BarList({ title, description, slices, cur }: { title: string; description?: string; slices: SliceView[]; cur: CurrencyInfo }) {
  const max = Math.max(1, ...slices.map((s) => s.amount));
  return (
    <ChartCard title={title} description={description} table={<SliceTable slices={slices} cur={cur} />}>
      {slices.length === 0 ? <Empty /> : (
        <ul className="flex flex-col gap-3">
          {slices.map((s, i) => (
            <li key={s.key} title={`${s.label}: ${formatMinor(s.amount, cur)} (${pct(s.share)})`}>
              <div className="mb-1 flex items-baseline justify-between gap-2 text-sm">
                <span className="truncate">{s.label}</span>
                <span className="tabular shrink-0"><span className="font-medium">{formatMinor(s.amount, cur)}</span> <span className="text-muted">· {pct(s.share)}</span></span>
              </div>
              <div className="h-2.5 rounded-full bg-surface-2">
                <div className="h-full rounded-full" style={{ width: `${Math.max(2, (s.amount / max) * 100)}%`, background: S(s.color ?? i + 1) }} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </ChartCard>
  );
}

function Empty() {
  return <p className="py-6 text-center text-sm text-muted">No spending in this period.</p>;
}
