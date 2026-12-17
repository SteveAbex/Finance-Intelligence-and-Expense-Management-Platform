import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader, Select } from "@/components/ui";
import { requireStaffArea } from "@/lib/auth/staff";
import { Table } from "../shared";

export const metadata: Metadata = { title: "Audit log" };

const PREFIXES = [
  { value: "", label: "All events" },
  { value: "advisory.", label: "Advisory access" },
  { value: "admin.", label: "Admin views" },
  { value: "staff.", label: "Staff changes" },
  { value: "auth.", label: "Sign-in and security" },
  { value: "account.", label: "Accounts" },
];

export default async function AuditPage({ searchParams }: PageProps<"/admin/audit">) {
  const { supabase } = await requireStaffArea("audit");
  const sp = await searchParams;
  const prefix = PREFIXES.find((p) => p.value === sp.type)?.value ?? "";
  const before = typeof sp.before === "string" && /^\d{1,18}$/.test(sp.before) ? Number(sp.before) : undefined;
  const { data, error } = await supabase.rpc("admin_audit_log", { p_limit: 100, p_before: before, p_prefix: prefix || undefined });
  if (error) throw new Error("Could not load the audit log");
  const last = data.at(-1);
  return (
    <>
      <PageHeader title="Audit log" description="Append-only record of sensitive actions. People are shown by the first characters of their id. Viewing this log is itself recorded." />
      <form method="get" className="mb-4 flex items-end gap-3">
        <div className="flex flex-col gap-1 text-sm font-medium"><label htmlFor="f-type">Show</label><Select id="f-type" name="type" defaultValue={prefix} className="w-56">{PREFIXES.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}</Select></div>
        <button className="min-h-11 rounded-lg border border-border bg-surface px-4 text-sm font-semibold hover:bg-surface-2">Apply</button>
      </form>
      <div className="rounded-xl border border-border bg-surface p-4">
        <Table head={["When (UTC)", "Who", "Role", "Action", "About", "Details"]} testId="audit-log"
          rows={data.map((e) => [new Date(e.occurred_at).toISOString().slice(0, 16).replace("T", " "), e.actor ?? "—", e.actor_role, e.action, e.target ?? "—",
            Object.keys(e.details ?? {}).length ? <code key={e.id} className="break-all text-xs">{JSON.stringify(e.details)}</code> : "—"])} />
      </div>
      {last && data.length === 100 && <Link className="mt-4 inline-block text-sm font-medium text-accent hover:underline" href={`/admin/audit?type=${encodeURIComponent(prefix)}&before=${last.id}`}>Older events →</Link>}
    </>
  );
}
