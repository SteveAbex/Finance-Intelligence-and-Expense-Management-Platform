"use server";

import { revalidatePath } from "next/cache";
import { buildTransaction } from "@/lib/domain/transactions";
import { refreshBudgetAlerts } from "@/lib/ledger/budgets";
import { loadLedger, rateLookup } from "@/lib/ledger/server";
import { offlineEntrySchema, toTransactionInput, type OfflineReference } from "@/lib/offline/entry";
import { allow } from "@/lib/security/rate-limit";

/** Accounts and categories for the offline form. Only names, ids and currencies; no balances or history. */
export async function offlineReferenceAction(): Promise<OfflineReference> {
  const ledger = await loadLedger();
  return {
    ownerId: ledger.user.id,
    savedAt: new Date().toISOString(),
    wallets: ledger.wallets.filter((w) => !w.archived_at).map((w) => ({ id: w.id, name: w.name, currency: w.currency })),
    categories: ledger.categories
      .filter((c) => !c.archived_at && (c.applies_to === "income" || c.applies_to === "expense"))
      .map((c) => {
        const parent = c.parent_id ? ledger.categories.find((p) => p.id === c.parent_id) : null;
        return { id: c.id, name: parent ? `${parent.name} › ${c.name}` : c.name, appliesTo: c.applies_to as "income" | "expense" };
      }),
  };
}

export type SyncResult =
  | { status: "saved" | "already_saved" }
  | { status: "rejected"; message: string }
  | { status: "retry" };

/**
 * Saves one transaction recorded offline. The entry's id becomes the row's client_mutation_id (unique), so
 * sending the same entry twice (a retry after a dropped reply, two open tabs) never creates a duplicate.
 */
export async function syncOfflineEntryAction(raw: unknown): Promise<SyncResult> {
  const parsed = offlineEntrySchema.safeParse(raw);
  if (!parsed.success) return { status: "rejected", message: "This entry is incomplete and cannot be saved." };
  const entry = parsed.data;
  const ledger = await loadLedger();
  const { supabase, workspace, user } = ledger;
  if (entry.ownerId !== user.id) return { status: "rejected", message: "This entry was recorded by a different account." };
  if (!(await allow("offlineSync", user.id))) return { status: "retry" };

  const { data: existing } = await supabase.from("transactions").select("id").eq("client_mutation_id", entry.id).limit(1);
  if (existing?.length) return { status: "already_saved" };

  const active = ledger.wallets.filter((w) => !w.archived_at);
  const built = await buildTransaction(
    toTransactionInput(entry, (id) => active.find((w) => w.id === id)?.currency),
    { wallets: active, currencies: ledger.currencies, baseCurrency: ledger.baseCurrency, lookupRate: rateLookup(supabase), today: ledger.today },
  );
  if (!built.ok) {
    const first = Object.values(built.errors).flat()[0] ?? "Please check the details.";
    return { status: "rejected", message: first };
  }
  const row = { ...built.row, fx_rate: built.row.fx_rate as unknown as number };
  if (row.category_id) {
    const cat = ledger.categories.find((c) => c.id === row.category_id);
    if (!cat || cat.archived_at) return { status: "rejected", message: "The category was removed. Record this entry again with another category." };
  }

  const { error } = await supabase
    .from("transactions")
    .insert({ ...row, workspace_id: workspace.id, frequency: "one_time", client_mutation_id: entry.id });
  if (error) {
    // Unique violation on client_mutation_id: another tab saved it between our check and insert.
    if (error.code === "23505") return { status: "already_saved" };
    if (error.code === "23514" && error.message && !/violates|constraint/i.test(error.message)) return { status: "rejected", message: error.message };
    return { status: "retry" };
  }
  return { status: "saved" };
}

/** Called once after a batch of entries is saved, so budgets and pages update once rather than per entry. */
export async function afterOfflineSyncAction() {
  await refreshBudgetAlerts();
  revalidatePath("/transactions");
  revalidatePath("/home");
}
