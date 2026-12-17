"use client";

import { useActionState } from "react";
import { Alert, Select } from "@/components/ui";
import { SubmitButton } from "@/components/ui/submit-button";
import { initialState } from "@/lib/action-state";
import { shareReviewAction, stopSharingAction } from "./actions";

export function ShareForm() {
  const [state, action] = useActionState(shareReviewAction, initialState);
  const v = state.values ?? {};
  return (
    <form key={JSON.stringify(state)} action={action} className="grid gap-4">
      <div className="flex flex-col gap-1 text-sm font-medium"><label htmlFor="f-purpose">What would you like help with?</label>
        <Select id="f-purpose" name="purpose" defaultValue={v.purpose ?? "general_review"}>
          <option value="general_review">A general financial review</option>
          <option value="budgeting">Budgeting</option>
          <option value="savings">Saving more</option>
          <option value="debt">Managing debt</option>
        </Select>
      </div>
      <fieldset className="grid gap-2">
        <legend className="mb-1 text-sm font-medium">What the advisor can see</legend>
        <label className="flex items-start gap-2 text-sm"><input type="radio" name="scope" value="report" defaultChecked={(v.scope ?? "report") === "report"} className="mt-0.5 size-4" />
          <span><span className="font-medium">Summary report only.</span> Your totals, health indicators, budgets and findings. Not individual transactions.</span></label>
        <label className="flex items-start gap-2 text-sm"><input type="radio" name="scope" value="report_and_transactions" defaultChecked={v.scope === "report_and_transactions"} className="mt-0.5 size-4" />
          <span><span className="font-medium">Summary report and transactions</span> from the last 90 days.</span></label>
      </fieldset>
      <div className="flex flex-col gap-1 text-sm font-medium"><label htmlFor="f-days">For how long</label>
        <Select id="f-days" name="days" defaultValue={v.days ?? "14"} className="sm:w-48"><option value="7">7 days</option><option value="14">14 days</option><option value="30">30 days</option></Select>
      </div>
      <label className="flex flex-col gap-1 text-sm font-medium">Message to the advisor (optional)
        <textarea name="message" maxLength={500} rows={3} defaultValue={v.message} className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-base font-normal sm:text-sm" />
      </label>
      <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="confirm" className="mt-0.5 size-4" />
        <span>I agree to share this with the platform&apos;s support advisors for the time chosen. I can stop at any time.</span></label>
      {state.error && <Alert tone="error">{state.error}</Alert>}
      {state.success && <Alert tone="success">{state.success}</Alert>}
      <div><SubmitButton pendingText="Sharing…">Share my review</SubmitButton></div>
    </form>
  );
}

export function StopSharingForm({ grantId }: { grantId: string }) {
  const [state, action] = useActionState(stopSharingAction, initialState);
  return (
    <form action={action} className="grid gap-2">
      <input type="hidden" name="grant" value={grantId} />
      {state.error && <Alert tone="error">{state.error}</Alert>}
      {state.success && <Alert tone="success">{state.success}</Alert>}
      <div><SubmitButton variant="danger" pendingText="Stopping…">Stop sharing now</SubmitButton></div>
    </form>
  );
}
