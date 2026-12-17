"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { Alert, Field, Input, Select } from "@/components/ui";
import { SubmitButton } from "@/components/ui/submit-button";
import { initialState } from "@/lib/action-state";
import { CATEGORY_FOR_KIND, PAYMENT_METHODS, TRANSACTION_KINDS, type TransactionKind } from "@/lib/domain/transactions";
import { RECURRENCE_OPTIONS } from "@/lib/domain/recurrence";
import { saveTransactionAction } from "./actions";

export type FormWallet = { id: string; name: string; type: string; currency: string };
export type FormCategory = { id: string; name: string; applies_to: string; parent_id: string | null; is_essential: boolean | null; is_fixed: boolean | null };

export type TransactionFormValues = {
  id?: string;
  kind: TransactionKind;
  occurredOn: string;
  description: string;
  amount: string;
  currency: string;
  fromWalletId: string;
  toWalletId: string;
  adjustmentDirection: "increase" | "decrease";
  walletAmount: string;
  toAmount: string;
  fxRate: string;
  interest: string;
  categoryId: string;
  paymentMethod: string;
  essential: "" | "yes" | "no";
  fixed: "" | "yes" | "no";
  emergency: boolean;
  notes: string;
  tags: string;
};

const LIABILITY = new Set(["loan", "credit_card"]);

/** Which accounts make sense on each side for a kind (the database enforces the same rules). */
function walletFilter(kind: TransactionKind, side: "from" | "to") {
  return (w: FormWallet) => {
    if (side === "to") {
      if (kind === "savings_contribution") return w.type === "savings";
      if (kind === "investment") return w.type === "investment";
      if (kind === "debt_repayment") return LIABILITY.has(w.type);
      if (kind === "income") return !LIABILITY.has(w.type);
      if (kind === "debt_drawdown") return !LIABILITY.has(w.type);
      return true;
    }
    if (kind === "debt_drawdown") return LIABILITY.has(w.type);
    if (kind === "debt_repayment" || kind === "savings_contribution" || kind === "investment") return !LIABILITY.has(w.type);
    return true;
  };
}

const FROM_LABEL: Partial<Record<TransactionKind, string>> = {
  expense: "Paid from",
  transfer: "From account",
  savings_contribution: "From account",
  investment: "From account",
  debt_repayment: "Paid from",
  debt_drawdown: "Loan or credit card",
  adjustment: "Account",
};
const TO_LABEL: Partial<Record<TransactionKind, string>> = {
  income: "Paid into",
  refund: "Refunded to",
  transfer: "To account",
  savings_contribution: "Savings account",
  investment: "Investment account",
  debt_repayment: "Loan or credit card",
  debt_drawdown: "Received into",
  adjustment: "Account",
};

export function TransactionForm({
  wallets, categories, currencies, baseCurrency, initial, allowRepeat,
}: {
  wallets: FormWallet[];
  categories: FormCategory[];
  currencies: { code: string }[];
  baseCurrency: string;
  initial: TransactionFormValues;
  allowRepeat: boolean;
}) {
  const [state, action] = useActionState(saveTransactionAction, initialState);
  const fe = state.fieldErrors ?? {};
  const v = { ...initial, ...(state.values ?? {}) } as Record<string, string | boolean>;
  const str = (k: string) => String(v[k] ?? "");

  const [kind, setKind] = useState<TransactionKind>(initial.kind);
  const [fromId, setFromId] = useState(initial.fromWalletId);
  const [toId, setToId] = useState(initial.toWalletId);
  const [currency, setCurrency] = useState(initial.currency);
  const [direction, setDirection] = useState(initial.adjustmentDirection);
  const [currencyTouched, setCurrencyTouched] = useState(Boolean(initial.id));

  // Keep controlled fields in step with values echoed back after a failed submit.
  // Uncontrolled selects ignore later defaultValue changes, so they are remounted after each response.
  const [version, setVersion] = useState(0);
  const [seen, setSeen] = useState(state);
  if (state !== seen) {
    setSeen(state);
    setVersion((n) => n + 1);
    if (state.values) {
      setKind((state.values.kind as TransactionKind) || kind);
      setFromId(state.values.fromWalletId ?? fromId);
      setToId(state.values.toWalletId ?? toId);
      setCurrency(state.values.currency || currency);
      setDirection((state.values.adjustmentDirection as "increase" | "decrease") || direction);
    }
  }

  const spec = TRANSACTION_KINDS.find((k) => k.value === kind)!;
  const usesFrom = spec.wallets === "from" || spec.wallets === "both" || (spec.wallets === "one" && direction === "decrease");
  const usesTo = spec.wallets === "to" || spec.wallets === "both" || (spec.wallets === "one" && direction === "increase");
  const fromOptions = wallets.filter(walletFilter(kind, "from"));
  const toOptions = wallets.filter(walletFilter(kind, "to"));
  const from = usesFrom ? wallets.find((w) => w.id === fromId) : undefined;
  const to = usesTo ? wallets.find((w) => w.id === toId) : undefined;
  const primary = from ?? to;
  const needsWalletAmount = !!primary && primary.currency !== currency;
  const needsToAmount = !!from && !!to && from.currency !== to.currency;
  const baseKnown =
    !primary || primary.currency === baseCurrency || currency === baseCurrency ||
    (kind !== "debt_repayment" && ((from && from.currency === baseCurrency) || (to && to.currency === baseCurrency)));
  const catType = CATEGORY_FOR_KIND[kind];
  const catOptions = catType ? categories.filter((c) => c.applies_to === catType) : [];
  const parents = catOptions.filter((c) => !c.parent_id);
  const childrenOf = (id: string) => catOptions.filter((c) => c.parent_id === id);

  const pickWallet = (side: "from" | "to", id: string) => {
    if (side === "from") setFromId(id);
    else setToId(id);
    const usesThisAsPrimary = side === "from" ? true : !usesFrom;
    const w = wallets.find((x) => x.id === id);
    if (w && usesThisAsPrimary && !currencyTouched) setCurrency(w.currency);
  };

  const isEdit = Boolean(initial.id);

  return (
    <form action={action} className="grid gap-4 sm:grid-cols-6" noValidate>
      {initial.id && <input type="hidden" name="id" value={initial.id} />}
      {state.error && <div className="sm:col-span-6"><Alert tone="error">{state.error}</Alert></div>}
      {state.warning && (
        <div className="flex flex-col gap-3 sm:col-span-6">
          <Alert tone="info">{state.warning}</Alert>
          <div className="flex flex-wrap gap-2">
            <SubmitButton name="confirmDuplicate" value="1" variant="secondary" pendingText="Saving…">Save anyway</SubmitButton>
            <Link href="/transactions" className="inline-flex min-h-11 items-center px-4 text-sm font-semibold text-muted hover:text-text">Cancel</Link>
          </div>
        </div>
      )}

      <div className="sm:col-span-3">
        <Field label="Type" htmlFor="t-kind" error={fe.kind}>
          <Select id="t-kind" name="kind" value={kind} onChange={(e) => setKind(e.target.value as TransactionKind)}>
            {TRANSACTION_KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
          </Select>
        </Field>
      </div>
      <div className="sm:col-span-3">
        <Field label="Date" htmlFor="t-date" error={fe.occurredOn}>
          <Input id="t-date" name="occurredOn" type="date" defaultValue={str("occurredOn")} required aria-invalid={!!fe.occurredOn} />
        </Field>
      </div>

      <div className="sm:col-span-6">
        <Field label="Description" htmlFor="t-desc" error={fe.description} hint="For example: Shoprite groceries, December salary, Ikeja Electric">
          <Input id="t-desc" name="description" defaultValue={str("description")} required maxLength={280} aria-invalid={!!fe.description} />
        </Field>
      </div>

      {kind === "adjustment" && (
        <div className="sm:col-span-6">
          <Field label="Adjustment" htmlFor="t-dir">
            <Select id="t-dir" name="adjustmentDirection" value={direction} onChange={(e) => setDirection(e.target.value as "increase" | "decrease")}>
              <option value="increase">Increase the balance</option>
              <option value="decrease">Decrease the balance</option>
            </Select>
          </Field>
          <p className="mt-1 text-xs text-muted">Adjustments correct a balance. They are not counted as income or spending.</p>
        </div>
      )}

      {usesFrom && (
        <div className="sm:col-span-3">
          <Field label={FROM_LABEL[kind] ?? "From account"} htmlFor="t-from" error={fe.fromWalletId}>
            <Select id="t-from" name="fromWalletId" value={fromId} onChange={(e) => pickWallet("from", e.target.value)} aria-invalid={!!fe.fromWalletId}>
              <option value="">Choose an account</option>
              {fromOptions.map((w) => <option key={w.id} value={w.id}>{w.name} ({w.currency})</option>)}
            </Select>
          </Field>
        </div>
      )}
      {usesTo && (
        <div className="sm:col-span-3">
          <Field label={TO_LABEL[kind] ?? "To account"} htmlFor="t-to" error={fe.toWalletId}>
            <Select id="t-to" name="toWalletId" value={toId} onChange={(e) => pickWallet("to", e.target.value)} aria-invalid={!!fe.toWalletId}>
              <option value="">Choose an account</option>
              {toOptions.map((w) => <option key={w.id} value={w.id}>{w.name} ({w.currency})</option>)}
            </Select>
          </Field>
          {toOptions.length === 0 && (
            <p className="mt-1 text-xs text-muted">
              You have no suitable account yet. <Link className="text-accent underline" href="/settings/wallets">Add one</Link>.
            </p>
          )}
        </div>
      )}

      <div className="sm:col-span-4">
        <Field label="Amount" htmlFor="t-amount" error={fe.amount}>
          <Input id="t-amount" name="amount" inputMode="decimal" autoComplete="off" defaultValue={str("amount")} placeholder="0.00" required aria-invalid={!!fe.amount} />
        </Field>
      </div>
      <div className="sm:col-span-2">
        <Field label="Currency" htmlFor="t-currency" error={fe.currency}>
          <Select id="t-currency" name="currency" value={currency} onChange={(e) => { setCurrency(e.target.value); setCurrencyTouched(true); }}>
            {currencies.map((c) => <option key={c.code} value={c.code}>{c.code}</option>)}
          </Select>
        </Field>
      </div>

      {needsWalletAmount && primary && (
        <div className="sm:col-span-3">
          <Field label={`Amount in ${primary.name} (${primary.currency})`} htmlFor="t-wamount" error={fe.walletAmount} hint="What the account actually moved by, including any bank charges">
            <Input id="t-wamount" name="walletAmount" inputMode="decimal" autoComplete="off" defaultValue={str("walletAmount")} aria-invalid={!!fe.walletAmount} />
          </Field>
        </div>
      )}
      {needsToAmount && to && (
        <div className="sm:col-span-3">
          <Field label={`Amount received in ${to.name} (${to.currency})`} htmlFor="t-toamount" error={fe.toAmount}>
            <Input id="t-toamount" name="toAmount" inputMode="decimal" autoComplete="off" defaultValue={str("toAmount")} aria-invalid={!!fe.toAmount} />
          </Field>
        </div>
      )}
      {!baseKnown && primary && (
        <div className="sm:col-span-3">
          <Field label={`Rate: 1 ${primary.currency} = ? ${baseCurrency}`} htmlFor="t-rate" error={fe.fxRate} hint="Leave blank to use the daily rate">
            <Input id="t-rate" name="fxRate" inputMode="decimal" autoComplete="off" defaultValue={str("fxRate")} aria-invalid={!!fe.fxRate} />
          </Field>
        </div>
      )}
      {kind === "debt_repayment" && (
        <div className="sm:col-span-3">
          <Field label="Of which interest and charges" htmlFor="t-interest" error={fe.interest} hint="Only the rest reduces what you owe">
            <Input id="t-interest" name="interest" inputMode="decimal" autoComplete="off" defaultValue={str("interest")} aria-invalid={!!fe.interest} />
          </Field>
        </div>
      )}

      {catType && (
        <div className="sm:col-span-3">
          <Field label="Category" htmlFor="t-cat" error={fe.categoryId}>
            <Select id="t-cat" name="categoryId" defaultValue={str("categoryId")} key={`${kind}-${version}`} aria-invalid={!!fe.categoryId}>
              <option value="">Choose a category</option>
              {parents.map((p) => {
                const kids = childrenOf(p.id);
                return kids.length ? (
                  <optgroup key={p.id} label={p.name}>
                    <option value={p.id}>{p.name}</option>
                    {kids.map((c) => <option key={c.id} value={c.id}>{p.name} › {c.name}</option>)}
                  </optgroup>
                ) : (
                  <option key={p.id} value={p.id}>{p.name}</option>
                );
              })}
            </Select>
          </Field>
        </div>
      )}
      {(kind === "expense" || kind === "income" || kind === "debt_repayment") && (
        <div className="sm:col-span-3">
          <Field label="Payment method" htmlFor="t-method" error={fe.paymentMethod}>
            <Select key={`m-${version}`} id="t-method" name="paymentMethod" defaultValue={str("paymentMethod")}>
              <option value="">Not specified</option>
              {PAYMENT_METHODS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
            </Select>
          </Field>
        </div>
      )}

      {kind === "expense" && (
        <fieldset className="grid gap-3 sm:col-span-6 sm:grid-cols-3">
          <legend className="mb-2 text-sm font-medium">About this expense <span className="font-normal text-muted">(optional, defaults to the category)</span></legend>
          <Field label="Essential or optional" htmlFor="t-ess">
            <Select key={`e-${version}`} id="t-ess" name="essential" defaultValue={str("essential")}>
              <option value="">Use category default</option>
              <option value="yes">Essential</option>
              <option value="no">Optional</option>
            </Select>
          </Field>
          <Field label="Fixed or variable" htmlFor="t-fixed">
            <Select key={`f-${version}`} id="t-fixed" name="fixed" defaultValue={str("fixed")}>
              <option value="">Use category default</option>
              <option value="yes">Fixed</option>
              <option value="no">Variable</option>
            </Select>
          </Field>
          <label className="flex min-h-11 items-center gap-2 self-end text-sm">
            <input key={`x-${version}`} type="checkbox" name="emergency" defaultChecked={v.emergency === true || v.emergency === "on"} className="size-4" />
            Emergency expense
          </label>
        </fieldset>
      )}

      <div className="sm:col-span-3">
        <Field label="Tags" htmlFor="t-tags" error={fe.tags} hint="Separate with commas, e.g. work, Christmas">
          <Input id="t-tags" name="tags" defaultValue={str("tags")} maxLength={300} />
        </Field>
      </div>
      <div className="sm:col-span-3">
        <Field label="Notes" htmlFor="t-notes" error={fe.notes}>
          <Input id="t-notes" name="notes" defaultValue={str("notes")} maxLength={2000} />
        </Field>
      </div>

      {allowRepeat && (
        <>
          <div className="sm:col-span-3">
            <Field label="Repeat" htmlFor="t-repeat" error={fe.repeat} hint="Future copies are added automatically on their dates">
              <Select key={`r-${version}`} id="t-repeat" name="repeat" defaultValue={str("repeat")}>
                {RECURRENCE_OPTIONS.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
              </Select>
            </Field>
          </div>
          <div className="sm:col-span-3">
            <Field label="Repeat until (optional)" htmlFor="t-until" error={fe.repeatUntil}>
              <Input id="t-until" name="repeatUntil" type="date" defaultValue={str("repeatUntil")} aria-invalid={!!fe.repeatUntil} />
            </Field>
          </div>
        </>
      )}

      <div className="flex flex-wrap gap-2 sm:col-span-6">
        <SubmitButton pendingText="Saving…">{isEdit ? "Save changes" : "Save transaction"}</SubmitButton>
        {!isEdit && <SubmitButton name="addAnother" value="1" variant="secondary" pendingText="Saving…">Save and add another</SubmitButton>}
        <Link href="/transactions" className="inline-flex min-h-11 items-center px-4 text-sm font-semibold text-muted hover:text-text">Cancel</Link>
      </div>
    </form>
  );
}
