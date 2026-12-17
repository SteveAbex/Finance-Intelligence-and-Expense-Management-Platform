"use client";

import { useActionState } from "react";
import { Alert, Field, Input } from "@/components/ui";
import { SubmitButton } from "@/components/ui/submit-button";
import { initialState } from "@/lib/action-state";
import { deleteAccountAction, saveConsentsAction } from "./actions";

const ITEMS = [
  { key: "ai_insights", title: "AI-written explanations", body: "An AI service rewrites calculated results in plain English. It never receives your name, email or notes." },
  { key: "aggregate_analytics", title: "Anonymous statistics", body: "Include my data in anonymous totals covering at least 20 people, used for financial education." },
  { key: "marketing_email", title: "Product news by email", body: "Occasional emails about new features." },
] as const;

export function ConsentsForm({ granted }: { granted: Record<string, boolean> }) {
  const [state, action] = useActionState(saveConsentsAction, initialState);
  return (
    <form action={action} className="flex flex-col gap-3">
      {state.error && <Alert tone="error">{state.error}</Alert>}
      {state.success && <Alert tone="success">{state.success}</Alert>}
      {ITEMS.map((i) => (
        <label key={i.key} className="flex items-start gap-3 rounded-lg border border-border p-3 text-sm">
          <input type="checkbox" name={i.key} defaultChecked={granted[i.key] ?? false} className="mt-0.5 size-4" />
          <span><strong className="font-semibold">{i.title}.</strong> {i.body}</span>
        </label>
      ))}
      <div><SubmitButton>Save choices</SubmitButton></div>
    </form>
  );
}

export function DeleteAccountForm({ email }: { email: string }) {
  const [state, action] = useActionState(deleteAccountAction, initialState);
  const fe = state.fieldErrors ?? {};
  return (
    <form action={action} className="grid gap-3 sm:max-w-md" noValidate>
      {state.error && <Alert tone="error">{state.error}</Alert>}
      <Field label={`Type ${email} to confirm`} htmlFor="confirmEmail" error={fe.confirmEmail}>
        <Input id="confirmEmail" name="confirmEmail" autoComplete="off" />
      </Field>
      <Field label="Password" htmlFor="delete-password" error={fe.password}>
        <Input id="delete-password" name="password" type="password" autoComplete="current-password" />
      </Field>
      <div><SubmitButton variant="danger" pendingText="Deleting…">Delete my account and data</SubmitButton></div>
    </form>
  );
}
