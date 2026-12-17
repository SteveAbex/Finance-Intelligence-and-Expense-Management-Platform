"use client";

import { useActionState } from "react";
import { Alert, Field, Input, Select } from "@/components/ui";
import { SubmitButton } from "@/components/ui/submit-button";
import { initialState } from "@/lib/action-state";
import {
  BUDGET_METHODS, COUNTRIES, EMPLOYMENT_STATUSES, INCOME_FREQUENCIES, INCOME_SOURCES, MONTHS, REPORT_FREQUENCIES, TIME_ZONES,
} from "@/lib/reference";
import { updateProfileAction } from "./actions";

export type ProfileValues = {
  fullName: string; email: string; countryCode: string; baseCurrency: string; timeZone: string; fyStartMonth: number;
  incomeFrequency: string; incomeSources: string[]; employmentStatus: string; reportFrequency: string;
  budgetMethod: string; monthlyBudget: string; savingsTargetPct: string; theme: string;
};

export function ProfileForm({ values, currencies }: { values: ProfileValues; currencies: { code: string; name: string }[] }) {
  const [state, action] = useActionState(updateProfileAction, initialState);
  const fe = state.fieldErrors ?? {};
  return (
    <form action={action} className="grid gap-4 sm:grid-cols-2" noValidate>
      {state.error && <div className="sm:col-span-2"><Alert tone="error">{state.error}</Alert></div>}
      {state.success && <div className="sm:col-span-2"><Alert tone="success">{state.success}</Alert></div>}
      <Field label="Full name" htmlFor="fullName" error={fe.fullName}>
        <Input id="fullName" name="fullName" defaultValue={values.fullName} maxLength={120} autoComplete="name" />
      </Field>
      <Field label="Email" htmlFor="email" hint="Contact support to change your sign-in email.">
        <Input id="email" value={values.email} readOnly disabled />
      </Field>
      <Field label="Country of residence" htmlFor="countryCode" error={fe.countryCode}>
        <Select id="countryCode" name="countryCode" defaultValue={values.countryCode}>
          {COUNTRIES.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
        </Select>
      </Field>
      <Field label="Preferred currency" htmlFor="baseCurrency" error={fe.baseCurrency} hint="Used for reports. Each account keeps its own currency.">
        <Select id="baseCurrency" name="baseCurrency" defaultValue={values.baseCurrency}>
          {currencies.map((c) => <option key={c.code} value={c.code}>{c.code} · {c.name}</option>)}
        </Select>
      </Field>
      <Field label="Time zone" htmlFor="timeZone" error={fe.timeZone}>
        <Select id="timeZone" name="timeZone" defaultValue={values.timeZone}>
          {TIME_ZONES.map((t) => <option key={t} value={t}>{t}</option>)}
        </Select>
      </Field>
      <Field label="Financial year starts in" htmlFor="fyStartMonth" error={fe.fyStartMonth}>
        <Select id="fyStartMonth" name="fyStartMonth" defaultValue={String(values.fyStartMonth)}>
          {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
        </Select>
      </Field>
      <Field label="Employment status" htmlFor="employmentStatus" error={fe.employmentStatus}>
        <Select id="employmentStatus" name="employmentStatus" defaultValue={values.employmentStatus}>
          {EMPLOYMENT_STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
        </Select>
      </Field>
      <Field label="Income frequency" htmlFor="incomeFrequency" error={fe.incomeFrequency}>
        <Select id="incomeFrequency" name="incomeFrequency" defaultValue={values.incomeFrequency}>
          {INCOME_FREQUENCIES.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
        </Select>
      </Field>
      <fieldset className="sm:col-span-2">
        <legend className="mb-2 text-sm font-medium">Income sources</legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {INCOME_SOURCES.map((s) => (
            <label key={s.value} className="flex min-h-11 items-center gap-2 rounded-lg border border-border px-3 text-sm">
              <input type="checkbox" name="incomeSources" value={s.value} defaultChecked={values.incomeSources.includes(s.value)} className="size-4" />
              {s.label}
            </label>
          ))}
        </div>
      </fieldset>
      <Field label="Budget method" htmlFor="budgetMethod" error={fe.budgetMethod}>
        <Select id="budgetMethod" name="budgetMethod" defaultValue={values.budgetMethod}>
          {BUDGET_METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
        </Select>
      </Field>
      <Field label="Monthly spending budget" htmlFor="monthlyBudget" error={fe.monthlyBudget}>
        <Input id="monthlyBudget" name="monthlyBudget" inputMode="decimal" defaultValue={values.monthlyBudget} className="tabular" />
      </Field>
      <Field label="Savings target (% of income)" htmlFor="savingsTargetPct" error={fe.savingsTargetPct}>
        <Input id="savingsTargetPct" name="savingsTargetPct" inputMode="decimal" defaultValue={values.savingsTargetPct} />
      </Field>
      <Field label="Reporting frequency" htmlFor="reportFrequency" error={fe.reportFrequency}>
        <Select id="reportFrequency" name="reportFrequency" defaultValue={values.reportFrequency}>
          {REPORT_FREQUENCIES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
        </Select>
      </Field>
      <Field label="Appearance" htmlFor="theme" error={fe.theme}>
        <Select id="theme" name="theme" defaultValue={values.theme}>
          <option value="system">Match my device</option>
          <option value="light">Light</option>
          <option value="dark">Dark</option>
        </Select>
      </Field>
      <div className="sm:col-span-2"><SubmitButton>Save profile</SubmitButton></div>
    </form>
  );
}
