import type { Metadata } from "next";
import Link from "next/link";
import { Alert, PageHeader } from "@/components/ui";
import { PURPOSE_LABEL, SCOPE_LABEL } from "@/lib/admin/advisory";
import { requireStaffArea } from "@/lib/auth/staff";
import { Table } from "../shared";

export const metadata: Metadata = { title: "Advisory reviews" };

export default async function AdvisoryListPage() {
  const { supabase } = await requireStaffArea("advisory");
  const { data, error } = await supabase.rpc("advisor_list_grants");
  if (error) throw new Error("Could not load reviews");
  return (
    <>
      <PageHeader title="Advisory reviews" description="People who have asked for a review and given time-limited permission. Each time you open a review it is recorded, and the person can see it." />
      {data.length === 0 ? <Alert>No one is sharing a review right now.</Alert> : (
        <div className="rounded-xl border border-border bg-surface p-4">
          <Table head={["Person", "Asked for", "What they shared", "Their message", "Access ends", ""]} testId="advisory-grants"
            rows={data.map((g) => [g.full_name || "—", PURPOSE_LABEL[g.purpose] ?? g.purpose, SCOPE_LABEL[g.scope] ?? g.scope, g.message ?? "—",
              new Date(g.expires_at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Lagos" }),
              <Link key={g.id} href={`/admin/advisory/${g.id}`} className="font-medium text-accent hover:underline">Open review</Link>])} />
        </div>
      )}
    </>
  );
}
