"use client";

import { useState } from "react";
import { Button, cx } from "@/components/ui";
import { SubmitButton } from "@/components/ui/submit-button";
import { pct } from "@/lib/domain/dashboard";
import { deleteBudgetAction } from "./actions";
import { BudgetForm } from "./budget-form";

export type BudgetRowView = {
  id: string; name: string; categoryId: string | null; spentText: string; limitText: string; remainingText: string; projectedText: string;
  dailyText: string; utilisation: number; state: "ok" | "warning" | "over"; thresholdPct: number; amountInput: string; daysLeft: number; current: boolean;
};

export function BudgetRow({ b, categories }: { b: BudgetRowView; categories: { id: string; name: string; parent_id: string | null }[] }) {
  const [editing, setEditing] = useState(false);
  const bar = b.state === "over" ? "bg-danger" : b.state === "warning" ? "bg-[var(--series-4)]" : "bg-accent";
  return (
    <li className="py-4" data-testid={`budget-${b.name}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="font-medium">{b.name}</p>
        <p className="tabular text-sm"><span className="font-semibold">{b.spentText}</span> <span className="text-muted">of {b.limitText}</span></p>
      </div>
      <div className="mt-2 h-2.5 rounded-full bg-surface-2" role="progressbar" aria-label={`${b.name} budget used`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(b.utilisation * 100)}>
        <div className={cx("h-full rounded-full", bar)} style={{ width: `${Math.min(100, b.utilisation * 100)}%` }} />
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className={cx("font-medium", b.state === "over" && "text-danger", b.state === "warning" && "text-text")}>
          {b.state === "over" ? `⚠ Over by ${b.remainingText}` : b.state === "warning" ? `⚠ ${pct(b.utilisation)} used, alert set at ${b.thresholdPct}%` : `${pct(b.utilisation)} used`}
        </span>
        <span className="text-muted">
          {b.current && b.state !== "over" ? `${b.remainingText} left · about ${b.dailyText} a day for ${b.daysLeft + 1} days` : !b.current ? `${b.state === "over" ? "" : `${b.remainingText} unspent`}` : ""}
          {b.current ? ` · on pace for ${b.projectedText} (estimate)` : ""}
        </span>
      </div>
      <div className="mt-2 flex gap-2">
        <Button type="button" variant="ghost" className="min-h-9 px-2 text-xs" onClick={() => setEditing((e) => !e)} aria-expanded={editing}>{editing ? "Close" : "Edit"}</Button>
        <form action={deleteBudgetAction}>
          <input type="hidden" name="id" value={b.id} />
          <SubmitButton variant="ghost" className="min-h-9 px-2 text-xs text-danger" pendingText="Removing…" aria-label={`Remove ${b.name} budget`}>Remove</SubmitButton>
        </form>
      </div>
      {editing && (
        <div className="mt-3 rounded-lg border border-border p-3">
          <BudgetForm categories={categories} initial={{ id: b.id, categoryId: b.categoryId, amount: b.amountInput, threshold: b.thresholdPct, name: b.name }} onDone={() => setEditing(false)} />
        </div>
      )}
    </li>
  );
}
