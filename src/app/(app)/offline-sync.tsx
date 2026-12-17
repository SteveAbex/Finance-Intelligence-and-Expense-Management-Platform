"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { listQueue, enqueue, offlineSupported, removeFromQueue, saveReference } from "@/lib/offline/store";
import { afterOfflineSyncAction, offlineReferenceAction, syncOfflineEntryAction } from "./offline-actions";

type Status = { saved: number; failed: number; offline: boolean };

async function runSync(userId: string): Promise<{ saved: number; failed: number }> {
  let saved = 0;
  const entries = await listQueue(userId);
  for (const entry of entries.filter((e) => !e.error)) {
    const result = await syncOfflineEntryAction(entry);
    if (result.status === "saved" || result.status === "already_saved") {
      await removeFromQueue(entry.id);
      if (result.status === "saved") saved++;
    } else if (result.status === "rejected") {
      await enqueue({ ...entry, error: result.message });
    } else {
      break; // Server busy or connection dropped: try again later.
    }
  }
  if (saved > 0) await afterOfflineSyncAction();
  const failed = (await listQueue(userId)).filter((e) => e.error).length;
  return { saved, failed };
}

/**
 * Sends transactions recorded offline as soon as the app is online and signed in, and keeps the device's
 * copy of account and category names current for the offline form. Runs in one tab at a time.
 */
export function OfflineSync({ userId }: { userId: string }) {
  const router = useRouter();
  const [status, setStatus] = useState<Status>({ saved: 0, failed: 0, offline: false });

  const sync = useCallback(async () => {
    if (!offlineSupported() || !navigator.onLine) return;
    const work = async () => {
      try {
        await saveReference(await offlineReferenceAction());
        const { saved, failed } = await runSync(userId);
        setStatus((s) => ({ ...s, saved: s.saved + saved, failed }));
        if (saved > 0) router.refresh();
      } catch {
        // Network dropped mid-sync; the queue is intact and the next "online" event retries.
      }
    };
    if (navigator.locks) await navigator.locks.request("offline-sync", { ifAvailable: true }, async (lock) => (lock ? work() : undefined));
    else await work();
  }, [userId, router]);

  useEffect(() => {
    const goOnline = () => {
      setStatus((s) => ({ ...s, offline: false }));
      void sync();
    };
    const goOffline = () => setStatus((s) => ({ ...s, offline: true }));
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    const t = setTimeout(() => {
      if (!navigator.onLine) goOffline();
      else void sync();
      navigator.serviceWorker?.ready.then((reg) => reg.active?.postMessage({ type: "refresh-shell" })).catch(() => undefined);
    }, 0);
    return () => {
      clearTimeout(t);
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
    };
  }, [sync]);

  if (!status.offline && status.saved === 0 && status.failed === 0) return null;
  return (
    <div className="mx-auto w-full max-w-6xl px-4 pt-4">
      {status.offline && (
        <p role="status" className="rounded-lg border border-border bg-surface-2 px-4 py-3 text-sm">
          You are offline. Figures on screen may be out of date.{" "}
          <a href="/offline" className="font-medium text-accent underline">Record a transaction offline</a>; it is saved when you reconnect.
        </p>
      )}
      {!status.offline && status.saved > 0 && (
        <p role="status" className="rounded-lg border border-success/40 bg-success-soft px-4 py-3 text-sm text-success">
          {status.saved === 1 ? "1 transaction recorded offline was saved." : `${status.saved} transactions recorded offline were saved.`}
        </p>
      )}
      {status.failed > 0 && (
        <p role="alert" className="mt-2 rounded-lg border border-danger/40 bg-danger-soft px-4 py-3 text-sm text-danger">
          {status.failed === 1 ? "1 offline entry could not be saved." : `${status.failed} offline entries could not be saved.`}{" "}
          <Link href="/offline" className="font-medium underline">Review</Link>
        </p>
      )}
    </div>
  );
}
