import type { ReactNode } from "react";
import { Button, Input } from "@/components/ui";

/** GET form for the reporting period (and any extra filters passed as children). */
export function PeriodForm({ from, to, children }: { from: string; to: string; children?: ReactNode }) {
  return (
    <form method="get" className="mb-6 flex flex-wrap items-end gap-3 rounded-xl border border-border bg-surface p-4" aria-label="Filters">
      <label className="flex flex-col gap-1 text-sm font-medium">From<Input type="date" name="from" defaultValue={from} required className="w-40" /></label>
      <label className="flex flex-col gap-1 text-sm font-medium">To<Input type="date" name="to" defaultValue={to} required className="w-40" /></label>
      {children}
      <Button type="submit" variant="secondary">Apply</Button>
    </form>
  );
}
