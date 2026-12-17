"use client";

import { useActionState, useState, useTransition } from "react";
import { Alert, Button, Field, Input } from "@/components/ui";
import { SubmitButton } from "@/components/ui/submit-button";
import { initialState } from "@/lib/action-state";
import { changePasswordAction, removeFactorAction, startEnrollAction, verifyEnrollAction, type EnrollState } from "./actions";

export function MfaSetup({ verifiedFactorId }: { verifiedFactorId?: string }) {
  const [enroll, setEnroll] = useState<EnrollState | null>(null);
  const [pending, start] = useTransition();
  const [state, verify] = useActionState(verifyEnrollAction, {} as EnrollState);
  const [removeState, remove] = useActionState(removeFactorAction, initialState);
  const current = state.qr ? state : enroll;

  if (verifiedFactorId) {
    return (
      <div className="flex flex-col gap-3">
        {state.success && <Alert tone="success">{state.success}</Alert>}
        {removeState.error && <Alert tone="error">{removeState.error}</Alert>}
        <p className="text-sm">Two-step verification is <strong className="text-success">on</strong>. You will be asked for a code from your authenticator app when you sign in.</p>
        <form action={remove} onSubmit={(e) => { if (!confirm("Turn off two-step verification? Your account will be less secure.")) e.preventDefault(); }}>
          <input type="hidden" name="factorId" value={verifiedFactorId} />
          <SubmitButton variant="secondary" pendingText="Turning off…">Turn off</SubmitButton>
        </form>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {removeState.success && <Alert tone="success">{removeState.success}</Alert>}
      <p className="text-sm text-muted">Protect your account with a code from an authenticator app such as Google Authenticator, Microsoft Authenticator or 1Password.</p>
      {enroll?.error && <Alert tone="error">{enroll.error}</Alert>}
      {!current?.qr ? (
        <div>
          <Button type="button" disabled={pending} onClick={() => start(async () => setEnroll(await startEnrollAction()))}>
            {pending ? "Starting…" : "Set up two-step verification"}
          </Button>
        </div>
      ) : (
        <form action={verify} className="flex flex-col gap-4" noValidate>
          {state.error && <Alert tone="error">{state.error}</Alert>}
          <input type="hidden" name="factorId" value={current.factorId} />
          <input type="hidden" name="qr" value={current.qr} />
          <input type="hidden" name="secret" value={current.secret} />
          <ol className="list-decimal space-y-2 pl-5 text-sm">
            <li>Scan this QR code with your authenticator app.</li>
            <li>Or enter this key manually: <code data-testid="totp-secret" className="break-all rounded bg-surface-2 px-1.5 py-0.5 text-xs">{current.secret}</code></li>
            <li>Enter the 6-digit code the app shows.</li>
          </ol>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={current.qr} alt="QR code for your authenticator app" width={180} height={180} className="rounded-lg bg-white p-2" />
          <Field label="6-digit code" htmlFor="enroll-code" error={state.fieldErrors?.code}>
            <Input id="enroll-code" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} className="tabular w-40 tracking-[0.3em]" />
          </Field>
          <div><SubmitButton pendingText="Verifying…">Verify and turn on</SubmitButton></div>
        </form>
      )}
    </div>
  );
}

export function ChangePasswordForm() {
  const [state, action] = useActionState(changePasswordAction, initialState);
  const fe = state.fieldErrors ?? {};
  return (
    <form action={action} className="grid gap-3 sm:max-w-md" noValidate>
      {state.error && <Alert tone="error">{state.error}</Alert>}
      {state.success && <Alert tone="success">{state.success}</Alert>}
      <Field label="Current password" htmlFor="current" error={fe.current}>
        <Input id="current" name="current" type="password" autoComplete="current-password" />
      </Field>
      <Field label="New password" htmlFor="new-password" error={fe.password} hint="At least 10 characters with upper and lowercase letters and a number.">
        <Input id="new-password" name="password" type="password" autoComplete="new-password" />
      </Field>
      <Field label="Confirm new password" htmlFor="confirm" error={fe.confirm}>
        <Input id="confirm" name="confirm" type="password" autoComplete="new-password" />
      </Field>
      <div><SubmitButton pendingText="Changing…">Change password</SubmitButton></div>
    </form>
  );
}
