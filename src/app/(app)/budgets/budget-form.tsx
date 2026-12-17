"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { Alert, Field, Input, Select } from "@/components/ui";
import { SubmitButton } from "@/components/ui/submit-button";
import { initialState } from "@/lib/action-state";
import { saveBudgetAction } from "./actions";

type Cat = { id: string; name: string; parent_id: string | null };

export function BudgetForm({ categories, initial, onDone }: {
  categories: Cat[];
  initial?: { id: string; categoryId: string | null; amount: string; threshold: number; name: string };
  onDone?: () => void;
}) {
  const [state, action] = useActionState(saveBudgetAction, initialState);
  const ref = useRef<HTMLFormElement>(null);
  const [version, setVersion] = useState(0);
  const [seen, setSeen] = useState(state);
  if (seen !== state) {
    setSeen(state);
    setVersion((v) => v + 1);
  }
  const doneRef = useRef(onDone);
  useEffect(() => { doneRef.current = onDone; }, [onDone]);
  useEffect(() => {
    if (state.success) {
      if (!initial) ref.current?.reset();
      doneRef.current?.();
    }
  }, [state, initial]);
  const fe = state.fieldErrors ?? {};
  const v = state.values ?? {};
  const p = initial ? `b-${initial.id.slice(0, 8)}` : "b-new";
  const parents = categories.filter((c) => !c.parent_id);

  return (
    <form ref={ref} action={action} className="grid gap-3 sm:grid-cols-6" noValidate>
      {initial && <input type="hidden" name="id" value={initial.id} />}
      {initial && <input type="hidden" name="categoryId" value={initial.categoryId ?? ""} />}
      {state.error && <div className="sm:col-span-6"><Alert tone="error">{state.error}</Alert></div>}
      {state.success && !initial && <div className="sm:col-span-6"><Alert tone="success">{state.success}</Alert></div>}
      {!initial && (
        <div className="sm:col-span-3">
          <Field label="Budget for" htmlFor={`${p}-cat`} error={fe.categoryId}>
            <Select key={version} id={`${p}-cat`} name="categoryId" defaultValue={v.categoryId ?? ""} aria-invalid={!!fe.categoryId}>
              <option value="">All spending (overall)</option>
              {parents.map((c) => {
                const kids = categories.filter((k) => k.parent_id === c.id);
                return kids.length ? (
                  <optgroup key={c.id} label={c.name}>
                    <option value={c.id}>{c.name}</option>
                    {kids.map((k) => <option key={k.id} value={k.id}>{c.name} › {k.name}</option>)}
                  </optgroup>
                ) : <option key={c.id} value={c.id}>{c.name}</option>;
              })}
            </Select>
          </Field>
        </div>
      )}
      <div className={initial ? "sm:col-span-3" : "sm:col-span-2"}>
        <Field label="Monthly limit" htmlFor={`${p}-amount`} error={fe.amount}>
          <Input id={`${p}-amount`} name="amount" inputMode="decimal" autoComplete="off" defaultValue={v.amount ?? initial?.amount ?? ""} aria-invalid={!!fe.amount} />
        </Field>
      </div>
      <div className={initial ? "sm:col-span-3" : "sm:col-span-1"}>
        <Field label="Alert at" htmlFor={`${p}-thr`} error={fe.threshold}>
          <Select key={`t${version}`} id={`${p}-thr`} name="threshold" defaultValue={v.threshold ?? String(initial?.threshold ?? 80)}>
            {[50, 60, 70, 75, 80, 85, 90, 95, 100].map((n) => <option key={n} value={n}>{n}%</option>)}
          </Select>
        </Field>
      </div>
      <div className="sm:col-span-6">
        <SubmitButton pendingText="Saving…">{initial ? "Save" : "Add budget"}</SubmitButton>
      </div>
    </form>
  );
}
