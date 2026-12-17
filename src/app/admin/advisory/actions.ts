"use server";

import { revalidatePath } from "next/cache";
import type { ActionState } from "@/lib/action-state";
import { getStaff } from "@/lib/auth/staff";
import { requireUser } from "@/lib/auth/dal";
import { allow, TOO_MANY } from "@/lib/security/rate-limit";
import { createClient } from "@/lib/supabase/server";

export async function addAdvisorNoteAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const staff = await getStaff();
  if (!staff?.mfaOk) return { error: "Not permitted." };
  if (!(await allow("adminWrite", (await requireUser()).id))) return { error: TOO_MANY };
  const grant = String(formData.get("grant") ?? "");
  const body = String(formData.get("body") ?? "").trim();
  if (!/^[0-9a-f-]{36}$/i.test(grant)) return { error: "Unknown review." };
  if (body.length < 1 || body.length > 2000) return { error: "Write a note of up to 2,000 characters.", values: { body } };
  const supabase = await createClient();
  const { error } = await supabase.rpc("advisor_add_note", { p_grant: grant, p_body: body });
  if (error) return { error: error.code === "42501" ? "This person's permission has ended, so the note was not sent." : "We could not send the note. Try again.", values: { body } };
  revalidatePath(`/admin/advisory/${grant}`);
  return { success: "Note sent. The person will see it in their app." };
}
