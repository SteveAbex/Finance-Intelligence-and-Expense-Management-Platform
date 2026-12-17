import type { Metadata } from "next";
import { Card, PageHeader } from "@/components/ui";
import { requireProfile } from "@/lib/auth/dal";
import { ConsentsForm, DeleteAccountForm } from "./forms";

export const metadata: Metadata = { title: "Privacy and data" };

export default async function PrivacyPage() {
  const { supabase, user } = await requireProfile();
  const { data } = await supabase.from("current_consents").select("purpose, granted");
  const granted = Object.fromEntries((data ?? []).map((c) => [c.purpose, c.granted]));
  return (
    <>
      <PageHeader title="Privacy and data" description="Your data belongs to you. Staff cannot see your records unless you grant a time-limited review." />
      <div className="flex flex-col gap-6">
        <Card>
          <h2 className="mb-3 font-semibold">Your choices</h2>
          <ConsentsForm granted={granted} />
        </Card>
        <Card>
          <h2 className="mb-1 font-semibold">Download your data</h2>
          <p className="mb-3 text-sm text-muted">A JSON file with your profile, accounts, categories, goals, settings and privacy history.</p>
          <a href="/api/export" className="inline-flex min-h-11 items-center rounded-lg border border-border px-4 text-sm font-semibold hover:bg-surface-2" download>Download my data</a>
        </Card>
        <Card className="border-danger/40">
          <h2 className="mb-1 font-semibold text-danger">Delete account</h2>
          <p className="mb-3 text-sm text-muted">Permanently deletes your account and all financial data. This cannot be undone. A record that an account was deleted is kept without your identity.</p>
          <DeleteAccountForm email={user.email} />
        </Card>
      </div>
    </>
  );
}
