"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { Alert, Field, Input } from "@/components/ui";
import { SubmitButton } from "@/components/ui/submit-button";
import { initialState } from "@/lib/action-state";
import { forgotPasswordAction, resetPasswordAction, signInAction, signUpAction, verifyMfaAction } from "./actions";

function PasswordInput({ id, name, autoComplete, invalid }: { id: string; name: string; autoComplete: string; invalid?: boolean }) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <Input id={id} name={name} type={show ? "text" : "password"} autoComplete={autoComplete} required
        aria-invalid={invalid} aria-describedby={invalid ? `${id}-error` : undefined} className="pr-16" />
      <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? "Hide password" : "Show password"}
        className="absolute inset-y-0 right-0 px-3 text-xs font-semibold text-muted hover:text-text">
        {show ? "Hide" : "Show"}
      </button>
    </div>
  );
}

export function SignInForm({ next, notice }: { next?: string; notice?: string }) {
  const [state, action] = useActionState(signInAction, initialState);
  const fe = state.fieldErrors ?? {};
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      {notice && <Alert tone="success">{notice}</Alert>}
      {state.error && <Alert tone="error">{state.error}</Alert>}
      <input type="hidden" name="next" value={next ?? ""} />
      <Field label="Email" htmlFor="email" error={fe.email}>
        <Input id="email" name="email" type="email" autoComplete="email" required defaultValue={state.values?.email}
          aria-invalid={!!fe.email} aria-describedby={fe.email ? "email-error" : undefined} />
      </Field>
      <Field label="Password" htmlFor="password" error={fe.password}>
        <PasswordInput id="password" name="password" autoComplete="current-password" invalid={!!fe.password} />
      </Field>
      <div className="text-right text-sm">
        <Link href="/forgot-password" className="font-medium text-accent hover:underline">Forgot password?</Link>
      </div>
      <SubmitButton pendingText="Signing in…">Sign in</SubmitButton>
    </form>
  );
}

export function SignUpForm() {
  const [state, action] = useActionState(signUpAction, initialState);
  const fe = state.fieldErrors ?? {};
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      {state.error && <Alert tone="error">{state.error}</Alert>}
      <Field label="Full name" htmlFor="fullName" error={fe.fullName}>
        <Input id="fullName" name="fullName" autoComplete="name" required defaultValue={state.values?.fullName}
          aria-invalid={!!fe.fullName} aria-describedby={fe.fullName ? "fullName-error" : undefined} />
      </Field>
      <Field label="Email" htmlFor="email" error={fe.email}>
        <Input id="email" name="email" type="email" autoComplete="email" required defaultValue={state.values?.email}
          aria-invalid={!!fe.email} aria-describedby={fe.email ? "email-error" : undefined} />
      </Field>
      <Field label="Password" htmlFor="password" error={fe.password} hint="At least 10 characters with upper and lowercase letters and a number.">
        <PasswordInput id="password" name="password" autoComplete="new-password" invalid={!!fe.password} />
      </Field>
      <div className="flex flex-col gap-1">
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" name="acceptTerms" className="mt-0.5 size-4 accent-[var(--accent)]" aria-invalid={!!fe.acceptTerms} />
          <span>
            I agree to the <Link href="/terms" className="text-accent underline">terms</Link> and{" "}
            <Link href="/privacy" className="text-accent underline">privacy policy</Link>.
          </span>
        </label>
        {fe.acceptTerms && <p role="alert" className="text-xs font-medium text-danger">{fe.acceptTerms[0]}</p>}
      </div>
      <SubmitButton pendingText="Creating account…">Create account</SubmitButton>
    </form>
  );
}

export function ForgotPasswordForm() {
  const [state, action] = useActionState(forgotPasswordAction, initialState);
  const fe = state.fieldErrors ?? {};
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <Field label="Email" htmlFor="email" error={fe.email}>
        <Input id="email" name="email" type="email" autoComplete="email" required aria-invalid={!!fe.email} />
      </Field>
      <SubmitButton pendingText="Sending…">Send reset link</SubmitButton>
    </form>
  );
}

export function ResetPasswordForm() {
  const [state, action] = useActionState(resetPasswordAction, initialState);
  const fe = state.fieldErrors ?? {};
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      {state.error && <Alert tone="error">{state.error}</Alert>}
      <Field label="New password" htmlFor="password" error={fe.password} hint="At least 10 characters with upper and lowercase letters and a number.">
        <PasswordInput id="password" name="password" autoComplete="new-password" invalid={!!fe.password} />
      </Field>
      <Field label="Confirm new password" htmlFor="confirm" error={fe.confirm}>
        <PasswordInput id="confirm" name="confirm" autoComplete="new-password" invalid={!!fe.confirm} />
      </Field>
      <SubmitButton pendingText="Updating…">Update password</SubmitButton>
    </form>
  );
}

export function MfaForm({ next }: { next?: string }) {
  const [state, action] = useActionState(verifyMfaAction, initialState);
  const fe = state.fieldErrors ?? {};
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      {state.error && <Alert tone="error">{state.error}</Alert>}
      <input type="hidden" name="next" value={next ?? ""} />
      <Field label="6-digit code" htmlFor="code" error={fe.code}>
        <Input id="code" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} required
          className="tabular text-center text-lg tracking-[0.4em]" aria-invalid={!!fe.code} autoFocus />
      </Field>
      <SubmitButton pendingText="Verifying…">Verify</SubmitButton>
    </form>
  );
}
