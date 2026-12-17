"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { Alert, Field, Input, Select } from "@/components/ui";
import { SubmitButton } from "@/components/ui/submit-button";
import { initialState } from "@/lib/action-state";
import { WALLET_TYPES } from "@/lib/reference";
import { createWalletAction, updateWalletAction } from "./actions";

export type WalletFormValues = {
  id?: string; name: string; type: string; currency: string; openingBalance: string; openingDate: string;
  institution: string; monthlyRepayment: string; interestRatePct: string;
};

export function WalletForm({ currencies, initial, onDone }: { currencies: { code: string }[]; initial: WalletFormValues; onDone?: () => void }) {
  const [state, action] = useActionState(initial.id ? updateWalletAction : createWalletAction, initialState);
  const [type, setType] = useState(initial.type);
  const formRef = useRef<HTMLFormElement>(null);
  const fe = state.fieldErrors ?? {};
  const v = { ...initial, ...state.values };
  const liability = type === "loan" || type === "credit_card";
  const prefix = initial.id ? `w-${initial.id.slice(0, 8)}` : "w-new";

  const [seen, setSeen] = useState(state);
  if (state !== seen) {
    setSeen(state);
    if (state.success && !initial.id) setType(initial.type);
  }
  const onDoneRef = useRef(onDone);
  useEffect(() => { onDoneRef.current = onDone; }, [onDone]);
  // Runs once per server response (state identity changes only when the action returns).
  useEffect(() => {
    if (state.success) {
      if (!initial.id) formRef.current?.reset();
      onDoneRef.current?.();
    }
  }, [state, initial.id]);

  return (
    <form ref={formRef} action={action} className="grid gap-3 sm:grid-cols-6" noValidate>
      {initial.id && <input type="hidden" name="id" value={initial.id} />}
      {state.error && <div className="sm:col-span-6"><Alert tone="error">{state.error}</Alert></div>}
      {state.success && !initial.id && <div className="sm:col-span-6"><Alert tone="success">{state.success}</Alert></div>}
      <div className="sm:col-span-3">
        <Field label="Name" htmlFor={`${prefix}-name`} error={fe.name}>
          <Input id={`${prefix}-name`} name="name" defaultValue={v.name} required maxLength={60} aria-invalid={!!fe.name} />
        </Field>
      </div>
      <div className="sm:col-span-3">
        <Field label="Type" htmlFor={`${prefix}-type`} error={fe.type}>
          <Select id={`${prefix}-type`} name="type" value={type} onChange={(e) => setType(e.target.value)}>
            {WALLET_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
          </Select>
        </Field>
      </div>
      <div className="sm:col-span-2">
        <Field label="Currency" htmlFor={`${prefix}-currency`} error={fe.currency}>
          <Select id={`${prefix}-currency`} name="currency" defaultValue={v.currency}>
            {currencies.map((c) => <option key={c.code} value={c.code}>{c.code}</option>)}
          </Select>
        </Field>
      </div>
      <div className="sm:col-span-2">
        <Field label={liability ? "Amount owed" : "Opening balance"} htmlFor={`${prefix}-bal`} error={fe.openingBalance}>
          <Input id={`${prefix}-bal`} name="openingBalance" inputMode="decimal" defaultValue={v.openingBalance} className="tabular" aria-invalid={!!fe.openingBalance} />
        </Field>
      </div>
      <div className="sm:col-span-2">
        <Field label="Balance as of" htmlFor={`${prefix}-date`} error={fe.openingDate}>
          <Input id={`${prefix}-date`} name="openingDate" type="date" defaultValue={v.openingDate} required />
        </Field>
      </div>
      <div className="sm:col-span-2">
        <Field label="Institution (optional)" htmlFor={`${prefix}-inst`} error={fe.institution}>
          <Input id={`${prefix}-inst`} name="institution" defaultValue={v.institution} maxLength={80} placeholder="e.g. GTBank, Opay" />
        </Field>
      </div>
      {liability && (
        <>
          <div className="sm:col-span-2">
            <Field label="Monthly repayment" htmlFor={`${prefix}-rep`} error={fe.monthlyRepayment}>
              <Input id={`${prefix}-rep`} name="monthlyRepayment" inputMode="decimal" defaultValue={v.monthlyRepayment} className="tabular" />
            </Field>
          </div>
          <div className="sm:col-span-2">
            <Field label="Interest (% per year)" htmlFor={`${prefix}-rate`} error={fe.interestRatePct}>
              <Input id={`${prefix}-rate`} name="interestRatePct" inputMode="decimal" defaultValue={v.interestRatePct} />
            </Field>
          </div>
        </>
      )}
      <div className="flex items-end sm:col-span-6">
        <SubmitButton>{initial.id ? "Save changes" : "Add account"}</SubmitButton>
      </div>
    </form>
  );
}
