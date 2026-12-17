"use server";

import { revalidatePath } from "next/cache";
import type { ActionState } from "@/lib/action-state";
import { getStaff } from "@/lib/auth/staff";
import { requireUser } from "@/lib/auth/dal";
import { allow, TOO_MANY } from "@/lib/security/rate-limit";
import { createClient } from "@/lib/supabase/server";

const ROLES = ["support_advisor", "platform_admin", "super_admin", "none"];

export async function setStaffRoleAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const staff = await getStaff();
  if (staff?.role !== "super_admin" || !staff.mfaOk) return { error: "Not permitted." };
  if (!(await allow("adminWrite", (await requireUser()).id))) return { error: TOO_MANY };
  const email = String(formData.get("email") ?? "").trim();
  const role = String(formData.get("role") ?? "");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return { error: "Enter a valid email address.", values: { email, role } };
  if (!ROLES.includes(role)) return { error: "Choose a role.", values: { email, role } };
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_set_staff_role", { p_email: email, p_role: role === "none" ? (null as unknown as string) : role });
  if (error) {
    const msg = error.code === "P0002" ? "There is no account with that email." : error.message.includes("own role") ? "You cannot change your own role." : "We could not change the role.";
    return { error: msg, values: { email, role } };
  }
  revalidatePath("/admin/staff");
  return { success: role === "none" ? "Staff access removed." : "Role saved." };
}
