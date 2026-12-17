import "server-only";
import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";

export type StaffRole = "support_advisor" | "platform_admin" | "super_admin";

export const ROLE_LABEL: Record<StaffRole, string> = {
  support_advisor: "Support advisor",
  platform_admin: "Platform administrator",
  super_admin: "Super administrator",
};

/** Areas of the admin dashboard each role may open. The database enforces the same rules. */
export const ROLE_AREAS: Record<StaffRole, ("overview" | "behaviour" | "recommendations" | "advisory" | "staff" | "audit")[]> = {
  support_advisor: ["advisory"],
  platform_admin: ["overview", "behaviour", "recommendations"],
  super_admin: ["overview", "behaviour", "recommendations", "advisory", "staff", "audit"],
};

/** The signed-in user's staff role (null for ordinary users) and whether the session is two-step verified. */
export const getStaff = cache(async (): Promise<{ role: StaffRole; mfaOk: boolean } | null> => {
  await requireUser();
  const supabase = await createClient();
  const { data } = await supabase.rpc("my_staff_role");
  const row = data?.[0];
  return row ? { role: row.role as StaffRole, mfaOk: row.mfa_ok } : null;
});

/**
 * Admin pages: non-staff get a plain 404 (the admin area is not advertised). Staff without a
 * two-step-verified session are sent to a page that explains how to turn it on.
 */
export async function requireStaffArea(area: (typeof ROLE_AREAS)[StaffRole][number]) {
  const staff = await getStaff();
  if (!staff) notFound();
  if (!staff.mfaOk) redirect("/admin/verify");
  if (!ROLE_AREAS[staff.role].includes(area)) notFound();
  const supabase = await createClient();
  return { ...staff, supabase };
}
