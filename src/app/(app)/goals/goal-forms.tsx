"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { Alert, Button, Field, Input, Select } from "@/components/ui";
import { SubmitButton } from "@/components/ui/submit-button";
import { initialState } from "@/lib/action-state";
import { GOAL_TYPES } from "@/lib/reference";
import { addContributionAction, saveGoalAction } from "./actions";

export type GoalFormValues = {
  id?: string; name: string; type: string; target: string; currency: string; targetDate: string;
  contributionFrequency: string; linkedWalletId: string; starting: string;
};

function useResetOnSuccess(state: { success?: string }, reset: boolean, onDone?: () => void) {
  const ref = useRef<HTMLFormElement>(null);
  const doneRef = useRef(onDone);
  useEffect(() => { doneRef.current = onDone; }, [onDone]);
  useEffect(() => {
    if (state.success) {
      if (reset) ref.current?.reset();
      doneRef.current?.();
    }
  }, [state, reset]);
  return ref;
}

export function GoalForm({ initial, currencies, wallets, onDone }: {
  initial: GoalFormValues;
  currencies: { code: string }[];
  wallets: { id: string; name: string; currency: string }[];
  onDone?: () => void;
}) {
  const [state, action] = useActionState(saveGoalAction, initialState);
  const ref = useResetOnSuccess(state, !initial.id, onDone);
  const [version, setVersion] = useState(0);
  const [seen, setSeen] = useState(state);
  if (seen !== state) {
    setSeen(state);
    setVersion((n) => n + 1);
  }
  const fe = state.fieldErrors ?? {};
  const v = { ...initial, ...(state.values ?? {}) };
  const p = initial.id ? `g-${initial.id.slice(0, 8)}` : "g-new";
  return (
    <form ref={ref} action={action} className="grid gap-3 sm:grid-cols-6" noValidate>
      {initial.id && <input type="hidden" name="id" value={initial.id} />}
      {state.error && <div className="sm:col-span-6"><Alert tone="error">{state.error}</Alert></div>}
      {state.success && !initial.id && <div className="sm:col-span-6"><Alert tone="success">{state.success}</Alert></div>}
      <div className="sm:col-span-3">
        <Field label="Goal name" htmlFor={`${p}-name`} error={fe.name}>
          <Input id={`${p}-name`} name="name" defaultValue={v.name} maxLength={80} aria-invalid={!!fe.name} />
        </Field>
      </div>
      <div className="sm:col-span-3">
        <Field label="Goal type" htmlFor={`${p}-type`} error={fe.type}>
          <Select key={`t${version}`} id={`${p}-type`} name="type" defaultValue={v.type}>
            {GOAL_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
          </Select>
        </Field>
      </div>
      <div className="sm:col-span-2">
        <Field label="Target amount" htmlFor={`${p}-target`} error={fe.target}>
          <Input id={`${p}-target`} name="target" inputMode="decimal" autoComplete="off" defaultValue={v.target} aria-invalid={!!fe.target} />
        </Field>
      </div>
      <div className="sm:col-span-1">
        <Field label="Currency" htmlFor={`${p}-cur`} error={fe.currency}>
          <Select key={`c${version}`} id={`${p}-cur`} name="currency" defaultValue={v.currency}>
            {currencies.map((c) => <option key={c.code} value={c.code}>{c.code}</option>)}
          </Select>
        </Field>
      </div>
      <div className="sm:col-span-3">
        <Field label="Target date (optional)" htmlFor={`${p}-date`} error={fe.targetDate}>
          <Input id={`${p}-date`} name="targetDate" type="date" defaultValue={v.targetDate} aria-invalid={!!fe.targetDate} />
        </Field>
      </div>
      <div className="sm:col-span-2">
        <Field label="Contribute" htmlFor={`${p}-freq`}>
          <Select key={`f${version}`} id={`${p}-freq`} name="contributionFrequency" defaultValue={v.contributionFrequency}>
            <option value="monthly">Monthly</option>
            <option value="weekly">Weekly</option>
          </Select>
        </Field>
      </div>
      <div className="sm:col-span-2">
        <Field label="Track with account (optional)" htmlFor={`${p}-wallet`} error={fe.linkedWalletId} hint="Progress follows that account's balance">
          <Select key={`w${version}`} id={`${p}-wallet`} name="linkedWalletId" defaultValue={v.linkedWalletId}>
            <option value="">No, I will record contributions</option>
            {wallets.map((w) => <option key={w.id} value={w.id}>{w.name} ({w.currency})</option>)}
          </Select>
        </Field>
      </div>
      <div className="sm:col-span-2">
        <Field label="Already saved (optional)" htmlFor={`${p}-start`} error={fe.starting} hint="Ignored when tracking an account">
          <Input id={`${p}-start`} name="starting" inputMode="decimal" autoComplete="off" defaultValue={v.starting} aria-invalid={!!fe.starting} />
        </Field>
      </div>
      <div className="sm:col-span-6"><SubmitButton pendingText="Saving…">{initial.id ? "Save goal" : "Add goal"}</SubmitButton></div>
    </form>
  );
}

export function ContributionForm({ goalId, today }: { goalId: string; today: string }) {
  const [state, action] = useActionState(addContributionAction, initialState);
  const ref = useResetOnSuccess(state, true);
  const fe = state.fieldErrors ?? {};
  const p = `c-${goalId.slice(0, 8)}`;
  return (
    <form ref={ref} action={action} className="grid gap-3 sm:grid-cols-6" noValidate>
      <input type="hidden" name="goalId" value={goalId} />
      {state.error && <div className="sm:col-span-6"><Alert tone="error">{state.error}</Alert></div>}
      {state.success && <div className="sm:col-span-6"><Alert tone="success">{state.success}</Alert></div>}
      <div className="sm:col-span-2">
        <Field label="Amount" htmlFor={`${p}-amt`} error={fe.amount}>
          <Input id={`${p}-amt`} name="amount" inputMode="decimal" autoComplete="off" defaultValue={state.values?.amount ?? ""} aria-invalid={!!fe.amount} />
        </Field>
      </div>
      <div className="sm:col-span-2">
        <Field label="Type" htmlFor={`${p}-dir`}>
          <Select id={`${p}-dir`} name="direction" defaultValue="add">
            <option value="add">Add to goal</option>
            <option value="withdraw">Take out</option>
          </Select>
        </Field>
      </div>
      <div className="sm:col-span-2">
        <Field label="Date" htmlFor={`${p}-date`} error={fe.occurredOn}>
          <Input id={`${p}-date`} name="occurredOn" type="date" defaultValue={today} max={today} aria-invalid={!!fe.occurredOn} />
        </Field>
      </div>
      <div className="sm:col-span-4">
        <Field label="Note (optional)" htmlFor={`${p}-note`}>
          <Input id={`${p}-note`} name="note" maxLength={200} />
        </Field>
      </div>
      <div className="flex items-end sm:col-span-2"><SubmitButton variant="secondary" pendingText="Saving…">Record</SubmitButton></div>
    </form>
  );
}

export function Toggle({ label, children }: { label: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <Button type="button" variant="ghost" className="min-h-9 px-2 text-xs" aria-expanded={open} onClick={() => setOpen((o) => !o)}>{open ? "Close" : label}</Button>
      {open && <div className="mt-2 rounded-lg border border-border p-3">{children}</div>}
    </div>
  );
}
