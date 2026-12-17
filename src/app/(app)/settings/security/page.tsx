import type { Metadata } from "next";
import { Card, PageHeader } from "@/components/ui";
import { requireProfile } from "@/lib/auth/dal";
import { ChangePasswordForm, MfaSetup } from "./forms";

export const metadata: Metadata = { title: "Security" };

const EVENT_LABELS: Record<string, string> = {
  "account.created": "Account created",
  "auth.signed_in": "Signed in",
  "auth.signed_out": "Signed out",
  "auth.signed_out_everywhere": "Signed out on all devices",
  "auth.password_changed": "Password changed",
  "auth.mfa_enrolled": "Two-step verification turned on",
  "auth.mfa_removed": "Two-step verification turned off",
  "profile.updated": "Profile updated",
  "onboarding.completed": "Setup completed",
  "data.exported": "Data exported",
  "consent.changed": "Privacy choices changed",
};

export default async function SecurityPage() {
  const { supabase, profile } = await requireProfile();
  const [{ data: factors }, { data: events }] = await Promise.all([
    supabase.auth.mfa.listFactors(),
    supabase.from("audit_log").select("id, occurred_at, action, details").order("occurred_at", { ascending: false }).limit(15),
  ]);
  const verified = factors?.totp.find((f) => f.status === "verified");
  const fmt = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: profile.time_zone });
  return (
    <>
      <PageHeader title="Security" description="Sign-in protection and recent account activity." />
      <div className="flex flex-col gap-6">
        <Card>
          <h2 className="mb-3 font-semibold">Two-step verification</h2>
          <MfaSetup verifiedFactorId={verified?.id} />
        </Card>
        <Card>
          <h2 className="mb-3 font-semibold">Change password</h2>
          <ChangePasswordForm />
        </Card>
        <Card>
          <h2 className="mb-1 font-semibold">Sessions</h2>
          <p className="mb-3 text-sm text-muted">Signed in on a shared or lost device? Sign out everywhere, including this device.</p>
          <form action="/auth/sign-out" method="post">
            <input type="hidden" name="scope" value="global" />
            <button className="min-h-11 rounded-lg border border-border px-4 text-sm font-semibold hover:bg-surface-2">Sign out on all devices</button>
          </form>
        </Card>
        <Card>
          <h2 className="mb-3 font-semibold">Recent activity</h2>
          <ul className="divide-y divide-border text-sm">
            {(events ?? []).map((e) => (
              <li key={e.id} className="flex justify-between gap-3 py-2">
                <span>{EVENT_LABELS[e.action] ?? e.action}</span>
                <time className="tabular text-muted" dateTime={e.occurred_at}>{fmt.format(new Date(e.occurred_at))}</time>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  );
}
