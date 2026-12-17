"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { echo, type ActionState } from "@/lib/action-state";
import { refreshBudgetAlerts } from "@/lib/ledger/budgets";
import { loadLedger } from "@/lib/ledger/server";
import { MoneyParseError, parseMoneyToMinor } from "@/lib/money";
import { moneyInput } from "@/lib/validation";

const schema = z.object({
  id: z.union([z.literal(""), z.string().uuid()]).default(""),
  categoryId: z.union([z.literal(""), z.string().uuid()]).default(""),
  amount: moneyInput.refine((v) => v.trim() !== "", "Enter a budget amount"),
  threshold: z.coerce.number().int().min(50, "Choose between 50% and 100%").max(100, "Choose between 50% and 100%").default(80),
});

export async function saveBudgetAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase, workspace, currencies, baseCurrency, categories } = await loadLedger();
  const values = echo(formData, ["categoryId", "amount", "threshold"]);
  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    const fe: Record<string, string[]> = {};
    for (const i of parsed.error.issues) (fe[String(i.path[0])] ??= []).push(i.message);
    return { fieldErrors: fe, values };
  }
  const b = parsed.data;
  const units = currencies.find((c) => c.code === baseCurrency)?.minor_units ?? 2;
  let amount: bigint;
  try {
    amount = parseMoneyToMinor(b.amount, units);
    if (amount <= 0n) return { fieldErrors: { amount: ["Budget must be more than zero"] }, values };
  } catch (e) {
    return { fieldErrors: { amount: [e instanceof MoneyParseError ? e.message : "Enter a valid amount"] }, values };
  }
  if (b.categoryId && !categories.some((c) => c.id === b.categoryId && c.applies_to === "expense" && !c.archived_at)) {
    return { fieldErrors: { categoryId: ["Choose a spending category"] }, values };
  }
  const row = { category_id: b.categoryId || null, amount_minor: Number(amount), alert_threshold_pct: b.threshold };
  const { error } = b.id
    ? await supabase.from("budgets").update({ amount_minor: row.amount_minor, alert_threshold_pct: row.alert_threshold_pct }).eq("id", b.id)
    : await supabase.from("budgets").insert({ ...row, workspace_id: workspace.id });
  if (error) {
    if (error.code === "23505") return { fieldErrors: { categoryId: [b.categoryId ? "This category already has a budget. Edit it below." : "You already have an overall budget. Edit it below."] }, values };
    return { error: "We could not save this budget. Please try again.", values };
  }
  if (!b.categoryId) await supabase.from("profiles").update({ monthly_budget_minor: row.amount_minor }).eq("user_id", (await supabase.auth.getClaims()).data?.claims.sub ?? "");
  await refreshBudgetAlerts();
  revalidatePath("/budgets");
  revalidatePath("/home");
  return { success: b.id ? "Budget updated." : "Budget added." };
}

export async function deleteBudgetAction(formData: FormData) {
  const { supabase } = await loadLedger();
  const id = z.string().uuid().safeParse(formData.get("id"));
  if (!id.success) return;
  await supabase.from("budgets").delete().eq("id", id.data);
  revalidatePath("/budgets");
  revalidatePath("/home");
}
