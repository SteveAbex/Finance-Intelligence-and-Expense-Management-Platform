"use client";

import { useActionState, useEffect, useRef } from "react";
import { Alert } from "@/components/ui";
import { SubmitButton } from "@/components/ui/submit-button";
import { initialState } from "@/lib/action-state";
import { uploadReceiptAction } from "./receipt-actions";

export function ReceiptUpload({ transactionId }: { transactionId: string }) {
  const [state, action] = useActionState(uploadReceiptAction, initialState);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.success) ref.current?.reset();
  }, [state]);
  return (
    <form ref={ref} action={action} className="flex flex-col gap-3">
      <input type="hidden" name="transactionId" value={transactionId} />
      {state.error && <Alert tone="error">{state.error}</Alert>}
      {state.success && <Alert tone="success">{state.success}</Alert>}
      <label htmlFor="r-file" className="text-sm font-medium">Add a receipt</label>
      <input id="r-file" name="file" type="file" required accept="image/jpeg,image/png,image/webp,application/pdf" capture="environment"
        className="text-sm file:mr-3 file:min-h-11 file:rounded-lg file:border file:border-border file:bg-surface file:px-4 file:text-sm file:font-semibold" />
      <p className="text-xs text-muted">Photo or PDF, up to 10 MB.</p>
      <div><SubmitButton variant="secondary" pendingText="Uploading…">Upload</SubmitButton></div>
    </form>
  );
}
