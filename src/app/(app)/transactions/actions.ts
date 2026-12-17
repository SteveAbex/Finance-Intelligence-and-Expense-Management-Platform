"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { echo, type ActionState } from "@/lib/action-state";
import { requireProfile } from "@/lib/auth/dal";
import { nextOccurrence, parseRecurrence } from "@/lib/domain/recurrence";
import { buildTransaction } from "@/lib/domain/transactions";
import { refreshBudgetAlerts } from "@/lib/ledger/budgets";
import { loadLedger, rateLookup, setTransactionTags } from "@/lib/ledger/server";
import { isRealDate } from "@/lib/validation";

const FIELDS = [
  "kind", "occurredOn", "description", "amount", "currency", "fromWalletId", "toWalletId", "adjustmentDirection",
  "walletAmount", "toAmount", "fxRate", "interest", "categoryId", "paymentMethod", "essential", "fixed", "emergency",
  "notes", "tags", "repeat", "repeatUntil",
];

const idSchema = z.string().uuid();

function readForm(formData: FormData) {
  const get = (k: string) => {
    const v = formData.get(k);
    return typeof v === "string" ? v : "";
  };
  return {
    kind: get("kind"),
    occurredOn: get("occurredOn"),
    description: get("description"),
    amount: get("amount"),
    currency: get("currency"),
    fromWalletId: get("fromWalletId"),
    toWalletId: get("toWalletId"),
    adjustmentDirection: get("adjustmentDirection") || "increase",
    walletAmount: get("walletAmount"),
    toAmount: get("toAmount"),
    fxRate: get("fxRate"),
    interest: get("interest"),
    categoryId: get("categoryId"),
    paymentMethod: get("paymentMethod"),
    essential: get("essential"),
    fixed: get("fixed"),
    emergency: formData.get("emergency") === "on",
    notes: get("notes"),
    tags: get("tags").split(",").map((t) => t.trim()).filter(Boolean),
  };
}

function dbMessage(error: { code?: string; message?: string }): string {
  // The integrity trigger raises messages written for people; constraint violations and anything else get a generic one.
  const m = error.message ?? "";
  if ((error.code === "23514" || error.code === "23503") && !/violates|constraint/i.test(m) && m.length < 200) return m;
  return "We could not save this transaction. Please check the details and try again.";
}

export async function saveTransactionAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ledger = await loadLedger();
  const { supabase, workspace } = ledger;
  const values = echo(formData, FIELDS);
  const idRaw = formData.get("id");
  const editingId = typeof idRaw === "string" && idRaw ? idSchema.safeParse(idRaw) : null;
  if (editingId && !editingId.success) return { error: "Transaction not found." };

  const activeWallets = ledger.wallets.filter((w) => !w.archived_at || editingId);
  const built = await buildTransaction(readForm(formData), {
    wallets: activeWallets,
    currencies: ledger.currencies,
    baseCurrency: ledger.baseCurrency,
    lookupRate: rateLookup(supabase),
    today: ledger.today,
  });
  if (!built.ok) return { fieldErrors: built.errors, values };
  const { tags } = built;
  // fx_rate is numeric(20,10); it is sent as a decimal string so no precision is lost (the generated type says number).
  const row = { ...built.row, fx_rate: built.row.fx_rate as unknown as number };

  const cat = row.category_id ? ledger.categories.find((c) => c.id === row.category_id) : null;
  if (row.category_id && (!cat || (cat.archived_at && !editingId))) return { fieldErrors: { categoryId: ["Choose a category"] }, values };

  if (editingId) {
    const { data, error } = await supabase.from("transactions").update(row).eq("id", editingId.data).is("deleted_at", null).select("id");
    if (error) return { error: dbMessage(error), values };
    if (!data?.length) return { error: "Transaction not found." };
    await setTransactionTags(supabase, workspace.id, editingId.data, tags);
    await refreshBudgetAlerts();
    revalidatePath("/transactions");
    revalidatePath("/home");
    redirect("/transactions?notice=saved");
  }

  // Possible duplicate: same date, account, kind, amount and description as an existing entry.
  if (formData.get("confirmDuplicate") !== "1") {
    const { data: dup } = await supabase
      .from("transactions").select("id").eq("workspace_id", workspace.id).eq("dedupe_hash", row.dedupe_hash).is("deleted_at", null).limit(1);
    if (dup?.length) {
      return { warning: "This looks the same as a transaction you already recorded (same date, account, amount and description). Save it anyway?", values };
    }
  }

  let recurringRuleId: string | null = null;
  const repeat = parseRecurrence(String(formData.get("repeat") ?? ""));
  if (repeat) {
    const until = String(formData.get("repeatUntil") ?? "");
    if (until && (!isRealDate(until) || until < row.occurred_on)) return { fieldErrors: { repeatUntil: ["End date must be on or after the first date"] }, values };
    const { dedupe_hash: _hash, occurred_on: _date, ...template } = row;
    void _hash; void _date;
    const { data: rule, error } = await supabase
      .from("recurring_rules")
      .insert({
        workspace_id: workspace.id,
        template,
        frequency: repeat.frequency,
        interval_count: repeat.interval,
        start_on: row.occurred_on,
        next_run_on: nextOccurrence(row.occurred_on, repeat.frequency, repeat.interval, row.occurred_on),
        ends_on: until || null,
      })
      .select("id")
      .single();
    if (error) return { error: "We could not save the repeat schedule. Please try again.", values };
    recurringRuleId = rule.id;
  }

  const { data: created, error } = await supabase
    .from("transactions")
    .insert({ ...row, workspace_id: workspace.id, frequency: recurringRuleId ? "recurring" : "one_time", recurring_rule_id: recurringRuleId })
    .select("id")
    .single();
  if (error) {
    if (recurringRuleId) await supabase.from("recurring_rules").delete().eq("id", recurringRuleId);
    return { error: dbMessage(error), values };
  }
  await setTransactionTags(supabase, workspace.id, created.id, tags);
  await refreshBudgetAlerts();
  revalidatePath("/transactions");
  revalidatePath("/home");
  if (formData.get("addAnother") === "1") redirect(`/transactions/new?notice=added&kind=${row.kind}`);
  redirect(`/transactions?notice=added`);
}

export async function deleteTransactionAction(formData: FormData) {
  const { supabase } = await requireProfile();
  const id = idSchema.safeParse(formData.get("id"));
  if (!id.success) redirect("/transactions");
  await supabase.from("transactions").update({ deleted_at: new Date().toISOString() }).eq("id", id.data).is("deleted_at", null);
  await refreshBudgetAlerts();
  revalidatePath("/transactions");
  revalidatePath("/home");
  redirect(`/transactions?deleted=${id.data}`);
}

export async function restoreTransactionAction(formData: FormData) {
  const { supabase } = await requireProfile();
  const id = idSchema.safeParse(formData.get("id"));
  if (!id.success) redirect("/transactions");
  await supabase.from("transactions").update({ deleted_at: null }).eq("id", id.data);
  await refreshBudgetAlerts();
  revalidatePath("/transactions");
  revalidatePath("/home");
  redirect("/transactions?notice=restored");
}

export async function stopRecurringAction(formData: FormData) {
  const { supabase } = await requireProfile();
  const id = idSchema.safeParse(formData.get("ruleId"));
  const txn = idSchema.safeParse(formData.get("id"));
  if (!id.success) redirect("/transactions");
  await supabase.from("recurring_rules").update({ paused_at: new Date().toISOString() }).eq("id", id.data);
  revalidatePath("/transactions");
  redirect(txn.success ? `/transactions/${txn.data}?notice=stopped` : "/transactions");
}
