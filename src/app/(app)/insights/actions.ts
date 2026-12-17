"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireProfile } from "@/lib/auth/dal";

const Schema = z.object({
  id: z.string().uuid(),
  op: z.enum(["dismiss", "acted", "still_needed", "useful", "not_useful"]),
});

/** Records what the user did with an insight. Only status and feedback columns can be changed. */
export async function insightFeedbackAction(formData: FormData) {
  const parsed = Schema.safeParse({ id: formData.get("id"), op: formData.get("op") });
  if (!parsed.success) return;
  const { supabase } = await requireProfile();
  const { id, op } = parsed.data;
  const now = new Date().toISOString();
  if (op === "useful" || op === "not_useful") {
    await supabase.from("insights").update({ feedback: op }).eq("id", id);
  } else if (op === "still_needed") {
    // Only subscriptions can be confirmed as still needed (suppresses the question for 90 days).
    await supabase.from("insights").update({ status: "confirmed_needed", status_changed_at: now }).eq("id", id).eq("code", "forgotten_subscription");
  } else {
    await supabase.from("insights").update({ status: op === "dismiss" ? "dismissed" : "acted", status_changed_at: now }).eq("id", id);
  }
  revalidatePath("/insights");
  revalidatePath("/home");
}
