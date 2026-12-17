import type { ReactNode } from "react";
import { cx } from "@/components/ui";

export const pct = (x: number | null | undefined, digits = 0) => (x === null || x === undefined ? "—" : `${(x * 100).toFixed(digits)}%`);
export const num = (n: number | null | undefined) => (n === null || n === undefined ? "—" : new Intl.NumberFormat("en-NG").format(n));
export const todayUtc = () => new Date().toISOString().slice(0, 10);
export const longDate = (d: string) => new Date(d + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export function Stat({ label, value, hint, testId }: { label: string; value: ReactNode; hint?: string; testId?: string }) {
  return (
    <div className="rounded-xl border border-border bg-surface p-4" data-testid={testId}>
      <p className="text-xs font-medium text-muted">{label}</p>
      <p className="tabular mt-1 text-xl font-semibold">{value}</p>
      {hint && <p className="mt-0.5 text-xs text-muted">{hint}</p>}
    </div>
  );
}

export function Section({ title, description, children, className, testId }: { title: string; description?: string; children: ReactNode; className?: string; testId?: string }) {
  const id = title.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  return (
    <section aria-labelledby={id} className={cx("rounded-xl border border-border bg-surface p-4 sm:p-5", className)} data-testid={testId}>
      <h2 id={id} className="font-semibold">{title}</h2>
      {description && <p className="mt-0.5 text-xs text-muted">{description}</p>}
      <div className="mt-3">{children}</div>
    </section>
  );
}

/** Simple, accessible table; numbers right-aligned. */
export function Table({ head, rows, numeric = [], caption, testId }: { head: string[]; rows: ReactNode[][]; numeric?: number[]; caption?: string; testId?: string }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm" data-testid={testId}>
        {caption && <caption className="sr-only">{caption}</caption>}
        <thead className="text-left text-xs text-muted">
          <tr>{head.map((h, i) => <th key={h} scope="col" className={cx("py-1 pr-3 font-medium", numeric.includes(i) && "text-right")}>{h}</th>)}</tr>
        </thead>
        <tbody className="tabular divide-y divide-border">
          {rows.length === 0
            ? <tr><td colSpan={head.length} className="py-2 text-muted">Nothing to show for this period.</td></tr>
            : rows.map((r, ri) => <tr key={ri}>{r.map((c, i) => <td key={i} className={cx("py-1.5 pr-3", numeric.includes(i) && "text-right")}>{c}</td>)}</tr>)}
        </tbody>
      </table>
    </div>
  );
}
