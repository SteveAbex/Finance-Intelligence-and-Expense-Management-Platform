import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Terms of use" };

export default function TermsPage() {
  return (
    <main id="main" className="mx-auto max-w-2xl px-4 py-12 text-sm leading-6">
      <Link href="/" className="text-accent">← Home</Link>
      <h1 className="mt-4 text-2xl font-semibold">Terms of use</h1>
      <p className="mt-2 rounded-lg border border-border bg-surface-2 p-3 text-muted">Draft for legal review before public launch. Version 2026-12.</p>
      <h2 className="mt-6 font-semibold">The service</h2>
      <p>A tool to record and understand your personal finances. Insights and projections are estimates based on the data you enter. They are not regulated financial advice.</p>
      <h2 className="mt-6 font-semibold">Your account</h2>
      <p>Keep your password safe and turn on two-step verification. You are responsible for the accuracy of the records you enter.</p>
      <h2 className="mt-6 font-semibold">Fair use</h2>
      <p>Do not attempt to access other users&apos; data, disrupt the service or use it for unlawful purposes.</p>
    </main>
  );
}
