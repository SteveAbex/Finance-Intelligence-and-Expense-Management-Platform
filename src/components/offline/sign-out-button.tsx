"use client";

import { useState } from "react";
import { forgetPushDeviceAction } from "./actions";
import { clearOffline, listQueue, offlineSupported } from "@/lib/offline/store";

/**
 * Signs out and removes everything the app keeps on this device (the encryption key, cached accounts and any
 * queued offline entries), and this device's push subscription. If entries are still waiting to be sent,
 * the person is asked to confirm first, because signing out deletes them.
 */
export function SignOutButton({
  className = "rounded-lg px-3 py-2 text-sm font-medium text-muted hover:bg-surface-2 hover:text-text",
  formClassName = "shrink-0",
  label = "Sign out",
  scope,
  title,
}: { className?: string; formClassName?: string; label?: string; scope?: "global"; title?: string }) {
  const [pending, setPending] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    if (busy) return;
    setBusy(true);
    if (pending === null && offlineSupported()) {
      const waiting = (await listQueue().catch(() => [])).length;
      if (waiting > 0) {
        setPending(waiting);
        setBusy(false);
        return;
      }
    }
    try {
      await clearOffline().catch(() => undefined);
      const reg = "serviceWorker" in navigator ? await navigator.serviceWorker.getRegistration("/") : undefined;
      const sub = await reg?.pushManager?.getSubscription().catch(() => null);
      if (sub) {
        await forgetPushDeviceAction(sub.endpoint).catch(() => undefined);
        await sub.unsubscribe().catch(() => undefined);
      }
    } finally {
      form.submit();
    }
  }

  return (
    <form action="/auth/sign-out" method="post" onSubmit={onSubmit} className={`relative ${formClassName}`}>
      {scope && <input type="hidden" name="scope" value={scope} />}
      <button className={className} title={title} disabled={busy}>
        {pending !== null ? `${label} anyway` : label}
      </button>
      {pending !== null && (
        <div role="alert" className="absolute right-0 top-full z-40 mt-2 w-72 max-w-[calc(100vw-2rem)] rounded-lg border border-danger/40 bg-surface p-3 text-left text-sm shadow-lg">
          <p className="text-danger">
            {pending === 1 ? "1 offline entry has" : `${pending} offline entries have`} not been sent yet and will be deleted.
          </p>
          <p className="mt-1 text-muted">Stay signed in and open the app while online to send {pending === 1 ? "it" : "them"} first.</p>
          <button type="button" className="mt-2 min-h-11 rounded-lg border border-border px-3 text-sm font-medium hover:bg-surface-2" onClick={() => setPending(null)}>
            Stay signed in
          </button>
        </div>
      )}
    </form>
  );
}
