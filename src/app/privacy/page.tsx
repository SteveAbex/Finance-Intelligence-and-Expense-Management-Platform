import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Privacy policy" };

export default function PrivacyPolicyPage() {
  return (
    <main id="main" className="mx-auto max-w-2xl px-4 py-12 text-sm leading-6">
      <Link href="/" className="text-accent">← Home</Link>
      <h1 className="mt-4 text-2xl font-semibold">Privacy policy</h1>
      <p className="mt-2 rounded-lg border border-border bg-surface-2 p-3 text-muted">Draft for review by a Nigerian data protection practitioner before public launch. Version 2026-12.</p>
      <h2 className="mt-6 font-semibold">What we collect</h2>
      <p>Your name, email, country, currency and the financial records and preferences you enter. We do not collect bank login details, BVN or NIN.</p>
      <h2 className="mt-6 font-semibold">How we use it</h2>
      <p>To run the service you signed up for: calculating your reports, budgets, goals and alerts. Optional uses (AI-written explanations, anonymous statistics, product emails) happen only if you switch them on, and you can switch them off at any time in Settings.</p>
      <h2 className="mt-6 font-semibold">Who can see it</h2>
      <p>Only you. Staff see anonymous totals covering at least 20 people. A support review of your records happens only if you grant it, for a purpose and period you choose, and every access is logged and visible to you.</p>
      <h2 className="mt-6 font-semibold">Your rights</h2>
      <p>You can view, correct, export and delete your data from Settings. Deleting your account removes your financial records permanently.</p>
      <h2 className="mt-6 font-semibold">Where it is stored</h2>
      <p>With our hosting providers, which may be outside Nigeria, under agreements that protect your data as required by the Nigeria Data Protection Act 2023.</p>
    </main>
  );
}
