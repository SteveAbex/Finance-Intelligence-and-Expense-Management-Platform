import type { Metadata } from "next";
import { Alert, Card } from "@/components/ui";
import { PURPOSE_LABEL, SCOPE_LABEL } from "@/lib/admin/advisory";
import { requireProfile } from "@/lib/auth/dal";
import { ShareForm, StopSharingForm } from "./forms";

export const metadata: Metadata = { title: "Financial review" };

const ACTION_LABEL: Record<string, string> = {
  "advisory.granted": "You shared your review",
  "advisory.revoked": "You stopped sharing",
  "advisory.report_viewed": "An advisor opened your review",
  "advisory.transactions_viewed": "An advisor viewed your transactions",
  "advisory.note_added": "An advisor sent you a note",
};
const when = (t: string) => new Date(t).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Lagos" });

function activeGrant<T extends { revoked_at: string | null; expires_at: string }>(grants: T[]) {
  const now = Date.now();
  return grants.find((g) => !g.revoked_at && Date.parse(g.expires_at) > now);
}

export default async function AdvisoryPage({ searchParams }: PageProps<"/settings/advisory">) {
  const { notice } = await searchParams;
  const { supabase, user } = await requireProfile();
  const [{ data: grants }, { data: notes }, { data: history }] = await Promise.all([
    supabase.from("advisory_grants").select("id, purpose, scope, granted_at, expires_at, revoked_at").eq("user_id", user.id).order("granted_at", { ascending: false }).limit(10),
    supabase.from("advisory_notes").select("id, body, created_at").eq("user_id", user.id).order("created_at", { ascending: false }).limit(20),
    supabase.from("audit_log").select("id, occurred_at, action").eq("target_user_id", user.id).like("action", "advisory.%").order("occurred_at", { ascending: false }).limit(30),
  ]);
  const active = activeGrant(grants ?? []);

  return (
    <div className="grid gap-6">
      <Card>
        <h1 className="text-lg font-semibold">Free financial review</h1>
        <p className="mt-1 text-sm text-muted">
          Your financial information is private. Staff cannot see it unless you choose to share a review here. Access is limited to the time you pick, ends automatically, and you can stop it at any time. Every time an advisor opens your review, it is listed below.
        </p>
      </Card>

      {notice === "stopped" && !active && <Alert tone="success">Sharing stopped. Advisors can no longer open your review.</Alert>}
      {active ? (
        <Card data-testid="active-grant">
          <h2 className="font-semibold">You are sharing your review</h2>
          <dl className="mt-2 grid gap-1 text-sm sm:grid-cols-[10rem_1fr]">
            <dt className="text-muted">Help with</dt><dd>{PURPOSE_LABEL[active.purpose]}</dd>
            <dt className="text-muted">Shared</dt><dd>{SCOPE_LABEL[active.scope]}</dd>
            <dt className="text-muted">Access ends</dt><dd>{when(active.expires_at)}</dd>
          </dl>
          <div className="mt-4"><StopSharingForm grantId={active.id} /></div>
        </Card>
      ) : (
        <Card><h2 className="mb-3 font-semibold">Ask for a review</h2><ShareForm /></Card>
      )}

      <Card data-testid="advisor-notes">
        <h2 className="font-semibold">Notes from advisors</h2>
        {(notes ?? []).length === 0 ? <p className="mt-2 text-sm text-muted">No notes yet.</p> : (
          <ul className="mt-3 grid gap-2">{notes!.map((n) => <li key={n.id} className="rounded-lg bg-surface-2 p-3 text-sm"><p className="whitespace-pre-wrap">{n.body}</p><p className="mt-1 text-xs text-muted">{when(n.created_at)}</p></li>)}</ul>
        )}
      </Card>

      <Card data-testid="advisory-history">
        <h2 className="font-semibold">Access history</h2>
        {(history ?? []).length === 0 ? <p className="mt-2 text-sm text-muted">Nothing yet.</p> : (
          <ul className="mt-3 divide-y divide-border text-sm">{history!.map((h) => <li key={h.id} className="flex justify-between gap-4 py-2"><span>{ACTION_LABEL[h.action] ?? h.action}</span><span className="text-muted">{when(h.occurred_at)}</span></li>)}</ul>
        )}
      </Card>
    </div>
  );
}
