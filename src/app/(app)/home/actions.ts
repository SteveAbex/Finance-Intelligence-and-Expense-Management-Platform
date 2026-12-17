"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireProfile } from "@/lib/auth/dal";

export async function dismissAlertAction(formData: FormData) {
  const { supabase } = await requireProfile();
  const id = formData.get("id");
  if (id === "all") {
    await supabase.from("alerts").update({ read_at: new Date().toISOString() }).is("read_at", null);
  } else {
    const parsed = z.string().uuid().safeParse(id);
    if (!parsed.success) return;
    await supabase.from("alerts").update({ read_at: new Date().toISOString() }).eq("id", parsed.data);
  }
  revalidatePath("/home");
}
