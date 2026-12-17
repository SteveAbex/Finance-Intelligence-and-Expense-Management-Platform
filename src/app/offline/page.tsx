import type { Metadata } from "next";
import { OfflineEntryForm } from "./entry-form";

export const metadata: Metadata = { title: "Offline", robots: { index: false } };

/**
 * Public on purpose: the service worker stores this page and shows it whenever a page cannot load.
 * It contains no personal data; the form reads account names from encrypted storage on the device.
 */
export default function OfflinePage() {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex w-full max-w-2xl items-center gap-4 px-4 py-3">
          <a href="/home" className="font-semibold tracking-tight">Finance <span className="text-accent">Intelligence</span></a>
        </div>
      </header>
      <main id="main" className="mx-auto w-full max-w-2xl flex-1 px-4 py-6 sm:py-8">
        <OfflineEntryForm />
      </main>
    </div>
  );
}
