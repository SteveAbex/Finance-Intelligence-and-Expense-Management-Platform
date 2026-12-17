"use client";

import { Bar, BarChart, CartesianGrid, ComposedChart, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ChartCard } from "@/app/(app)/home/charts";

const S = (n: number) => `var(--series-${n})`;
const axisProps = { tick: { fontSize: 11, fill: "var(--muted)" }, tickLine: false, axisLine: false } as const;
const legendText = (value: string) => <span className="text-xs text-text">{value}</span>;
const pct = (x: number | null | undefined) => (x === null || x === undefined ? "—" : `${Math.round(x * 100)}%`);
const shortDay = (d: string) => new Date(d + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const monthLabel = (d: string) => new Date(d + "T00:00:00Z").toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });

function Box({ label, rows }: { label?: string; rows: { name: string; value: string; color: string }[] }) {
  return (
    <div className="rounded-lg border border-border bg-surface px-3 py-2 text-xs shadow-lg">
      {label && <p className="mb-1 font-semibold">{label}</p>}
      {rows.map((r) => (
        <p key={r.name} className="flex items-center gap-2">
          <span aria-hidden className="inline-block size-2.5 rounded-sm" style={{ background: r.color }} />
          <span className="text-muted">{r.name}</span>
          <span className="tabular ml-auto font-medium">{r.value}</span>
        </p>
      ))}
    </div>
  );
}

type TipProps = { active?: boolean; payload?: readonly { name?: unknown; value?: unknown; color?: unknown }[]; label?: unknown };

export function ActivityChart({ data }: { data: { day: string; active: number; new_users: number }[] }) {
  const rows = data.map((d) => ({ ...d, label: shortDay(d.day) }));
  return (
    <ChartCard title="Daily activity" description="People who used the app each day, and new sign-ups"
      table={<table className="w-full text-left text-xs"><thead className="text-muted"><tr><th className="py-1 font-medium">Day</th><th className="py-1 text-right font-medium">Active users</th><th className="py-1 text-right font-medium">New sign-ups</th></tr></thead>
        <tbody className="tabular divide-y divide-border">{rows.map((r) => <tr key={r.day}><td className="py-1">{r.label}</td><td className="py-1 text-right">{r.active}</td><td className="py-1 text-right">{r.new_users}</td></tr>)}</tbody></table>}>
      <div className="h-60" role="img" aria-label="Daily active users and new sign-ups; use View as table for the figures.">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={rows} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--grid)" />
            <XAxis dataKey="label" {...axisProps} minTickGap={16} />
            <YAxis {...axisProps} width={36} allowDecimals={false} />
            <Tooltip cursor={{ fill: "var(--surface-2)" }} content={({ active, payload, label }: TipProps) => active && payload?.length
              ? <Box label={String(label)} rows={payload.map((p) => ({ name: String(p.name), value: String(p.value ?? 0), color: String(p.color) }))} /> : null} />
            <Legend iconType="square" iconSize={10} formatter={legendText} itemSorter={null} />
            <Bar dataKey="new_users" name="New sign-ups" fill={S(3)} radius={[4, 4, 0, 0]} maxBarSize={14} isAnimationActive={false} />
            <Line dataKey="active" name="Active users" stroke={S(1)} strokeWidth={2} dot={false} activeDot={{ r: 4 }} isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </ChartCard>
  );
}

export function CategoryChart({ data }: { data: { category: string; share_of_users: number; avg_share_of_spend: number; users: number }[] }) {
  const rows = data.slice(0, 10);
  return (
    <ChartCard title="Most common spending categories" description="Share of users who spent in each category, and its average share of their spending"
      table={<table className="w-full text-left text-xs"><thead className="text-muted"><tr><th className="py-1 font-medium">Category</th><th className="py-1 text-right font-medium">Users</th><th className="py-1 text-right font-medium">Share of users</th><th className="py-1 text-right font-medium">Average share of spending</th></tr></thead>
        <tbody className="tabular divide-y divide-border">{data.map((r) => <tr key={r.category}><td className="py-1">{r.category}</td><td className="py-1 text-right">{r.users}</td><td className="py-1 text-right">{pct(r.share_of_users)}</td><td className="py-1 text-right">{pct(r.avg_share_of_spend)}</td></tr>)}</tbody></table>}>
      <div style={{ height: Math.max(120, rows.length * 44 + 40) }} role="img" aria-label="Bar chart of spending categories by share of users; use View as table for the figures.">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} layout="vertical" barGap={2} margin={{ top: 4, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid horizontal={false} stroke="var(--grid)" />
            <XAxis type="number" domain={[0, 1]} tickFormatter={(v: number) => pct(v)} {...axisProps} />
            <YAxis type="category" dataKey="category" width={130} {...axisProps} />
            <Tooltip cursor={{ fill: "var(--surface-2)" }} content={({ active, payload, label }: TipProps) => active && payload?.length
              ? <Box label={String(label)} rows={payload.map((p) => ({ name: String(p.name), value: pct(Number(p.value)), color: String(p.color) }))} /> : null} />
            <Legend iconType="square" iconSize={10} formatter={legendText} itemSorter={null} />
            <Bar dataKey="share_of_users" name="Share of users" fill={S(1)} radius={[0, 4, 4, 0]} maxBarSize={14} isAnimationActive={false} />
            <Bar dataKey="avg_share_of_spend" name="Average share of spending" fill={S(2)} radius={[0, 4, 4, 0]} maxBarSize={14} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </ChartCard>
  );
}

export function SavingsTrendChart({ data }: { data: { month: string; median_savings_rate: number | null; share_overspending: number | null }[] }) {
  const rows = data.map((d) => ({ ...d, label: monthLabel(d.month) }));
  // Whole-percent ticks: steps of 1, 2, 5, 10 or 20 points, up to just above the highest value.
  const top = Math.max(0.01, ...rows.flatMap((r) => [r.median_savings_rate ?? 0, r.share_overspending ?? 0]));
  const step = [0.01, 0.02, 0.05, 0.1, 0.2].find((st) => top / st <= 5) ?? 0.25;
  const ticks = Array.from({ length: Math.ceil(top / step + 1e-9) + 1 }, (_, i) => Math.round(i * step * 100) / 100);
  return (
    <ChartCard title="Savings behaviour" description="Median savings rate, and share of users who spent more than they earned, by month"
      table={<table className="w-full text-left text-xs"><thead className="text-muted"><tr><th className="py-1 font-medium">Month</th><th className="py-1 text-right font-medium">Median savings rate</th><th className="py-1 text-right font-medium">Spent more than earned</th></tr></thead>
        <tbody className="tabular divide-y divide-border">{rows.map((r) => <tr key={r.month}><td className="py-1">{r.label}</td><td className="py-1 text-right">{pct(r.median_savings_rate)}</td><td className="py-1 text-right">{pct(r.share_overspending)}</td></tr>)}</tbody></table>}>
      <div className="h-56" role="img" aria-label="Line chart of median savings rate and share of users overspending by month; use View as table for the figures.">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={rows} margin={{ top: 4, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--grid)" />
            <XAxis dataKey="label" {...axisProps} />
            <YAxis {...axisProps} width={40} ticks={ticks} domain={[0, ticks[ticks.length - 1]]} tickFormatter={(v: number) => pct(v)} />
            <Tooltip content={({ active, payload, label }: TipProps) => active && payload?.length
              ? <Box label={String(label)} rows={payload.map((p) => ({ name: String(p.name), value: pct(Number(p.value)), color: String(p.color) }))} /> : null} />
            <Legend iconType="square" iconSize={10} formatter={legendText} itemSorter={null} />
            <Line dataKey="median_savings_rate" name="Median savings rate" stroke={S(3)} strokeWidth={2} dot={{ r: 4, strokeWidth: 0, fill: S(3) }} connectNulls={false} isAnimationActive={false} />
            <Line dataKey="share_overspending" name="Spent more than earned" stroke={S(2)} strokeWidth={2} dot={{ r: 4, strokeWidth: 0, fill: S(2) }} connectNulls={false} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </ChartCard>
  );
}
