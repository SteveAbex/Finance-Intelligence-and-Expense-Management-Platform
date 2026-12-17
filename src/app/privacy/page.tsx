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
      <p>Your name, email, country, currency and the financial records and preferences you enter. We do not collect bank login details, BVN or NIN. To run and improve the service we also record which areas of the app you open each day (not what you see there), notifications we sent you, and security events such as sign-ins.</p>
      <h2 className="mt-6 font-semibold">How we use it</h2>
      <p>To run the service you signed up for: calculating your reports, budgets, goals and alerts. Optional uses (AI-written explanations, anonymous statistics, product emails) happen only if you switch them on, and you can switch them off at any time in Settings.</p>
      <h2 className="mt-6 font-semibold">Who can see it</h2>
      <p>Only you. Staff see anonymous totals covering at least 20 people. A support review of your records happens only if you grant it, for a purpose and period you choose, and every access is logged and visible to you.</p>
      <h2 className="mt-6 font-semibold">Your rights</h2>
      <p>You can view, correct, export and delete your data from Settings. Deleting your account removes your financial records permanently.</p>
      <h2 className="mt-6 font-semibold">AI explanations</h2>
      <p>If you allow AI-written insights, we send our AI provider (Anthropic) only the figures behind an insight, with names, descriptions and account details removed. It is not used to train models. The numbers always come from our own calculations.</p>
      <h2 className="mt-6 font-semibold">How long we keep it</h2>
      <p>Your financial records stay until you delete them or your account. Daily activity records and the notification log are kept for 13 months, server error records for 90 days, and expired support-review permissions for 2 years. The security log is kept for as long as the law requires; when you delete your account, your identity in it is replaced by an anonymous code.</p>
      <h2 className="mt-6 font-semibold">How we protect it</h2>
      <p>Connections are encrypted (HTTPS), and data is encrypted at rest by our database provider. Each person&apos;s data is separated at the database level, staff accounts need two-step verification, and sensitive actions are logged. If a breach puts your rights at risk, we will tell the Nigeria Data Protection Commission within 72 hours and tell you without undue delay.</p>
      <h2 className="mt-6 font-semibold">Where it is stored and who processes it</h2>
      <p>With our service providers: Supabase (database, sign-in, file storage), Vercel (hosting), Resend (email) and, only with your consent, Anthropic (AI wording). Some may be outside Nigeria, under agreements that protect your data as required by the Nigeria Data Protection Act 2023.</p>
      <h2 className="mt-6 font-semibold">Contact</h2>
      <p>For privacy questions or to make a complaint, contact our data protection officer (contact details to be added before launch). You can also complain to the Nigeria Data Protection Commission.</p>
    </main>
  );
}
