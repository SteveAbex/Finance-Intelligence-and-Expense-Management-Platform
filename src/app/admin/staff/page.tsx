import type { Metadata } from "next";
import { PageHeader } from "@/components/ui";
import { requireStaffArea, ROLE_LABEL, type StaffRole } from "@/lib/auth/staff";
import { Section, Table } from "../shared";
import { StaffRoleForm } from "./form";

export const metadata: Metadata = { title: "Staff" };

export default async function StaffPage() {
  const { supabase } = await requireStaffArea("staff");
  const { data, error } = await supabase.rpc("admin_list_staff");
  if (error) throw new Error("Could not load staff");
  return (
    <>
      <PageHeader title="Staff access" description="Support advisors see a person's review only while that person shares it. Platform administrators see anonymised totals only. Every change is recorded in the audit log." />
      <div className="grid gap-4">
        <Section title="Give or change a role"><StaffRoleForm /></Section>
        <Section title="Current staff">
          <Table head={["Name", "Email", "Role", "Since"]} testId="staff-list"
            rows={data.map((s) => [s.full_name || "—", s.email, ROLE_LABEL[s.role as StaffRole] ?? s.role, new Date(s.granted_at).toLocaleDateString("en-GB", { dateStyle: "medium", timeZone: "UTC" })])} />
        </Section>
      </div>
    </>
  );
}
