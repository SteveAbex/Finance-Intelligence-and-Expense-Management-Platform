"use client";

import { useActionState } from "react";
import { Alert } from "@/components/ui";
import { SubmitButton } from "@/components/ui/submit-button";
import { initialState } from "@/lib/action-state";
import { addAdvisorNoteAction } from "./actions";

export function NoteForm({ grantId }: { grantId: string }) {
  const [state, action] = useActionState(addAdvisorNoteAction, initialState);
  return (
    <form action={action} className="grid gap-3">
      <input type="hidden" name="grant" value={grantId} />
      <label htmlFor="note-body" className="text-sm font-medium">Recommendations for this person</label>
      <textarea id="note-body" name="body" required maxLength={2000} rows={5} defaultValue={state.values?.body}
        className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-base sm:text-sm" />
      {state.error && <Alert tone="error">{state.error}</Alert>}
      {state.success && <Alert tone="success">{state.success}</Alert>}
      <div><SubmitButton pendingText="Sending…">Send to the person</SubmitButton></div>
    </form>
  );
}
