"use server";

import { allow, TOO_MANY } from "@/lib/security/rate-limit";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireProfile } from "@/lib/auth/dal";
import { buildTransaction, type TransactionRow } from "@/lib/domain/transactions";
import { importRequestSchema, mapImportRow } from "@/lib/domain/import";
import { refreshBudgetAlerts } from "@/lib/ledger/budgets";
import { loadLedger, rateLookup } from "@/lib/ledger/server";

export type ImportState = {
  error?: string;
  result?: { batchId: string; imported: number; duplicates: number; skipped: { line: number; error: string }[] };
};

export async function importTransactionsAction(_prev: ImportState, formData: FormData): Promise<ImportState> {
  const ledger = await loadLedger();
  const { supabase, workspace } = ledger;
  if (!(await allow("import", ledger.user.id))) return { error: TOO_MANY };
  let raw: unknown;
  try {
    raw = JSON.parse(String(formData.get("payload") ?? ""));
  } catch {
    return { error: "We could not read the file. Please choose it again." };
  }
  const parsed = importRequestSchema.safeParse(raw);
  if (!parsed.success) return { error: "Check the column choices and try again. Files can have up to 2,000 rows." };
  const req = parsed.data;

  const wallet = ledger.wallets.find((w) => w.id === req.walletId && !w.archived_at);
  if (!wallet) return { error: "Choose the account this statement belongs to." };
  if (wallet.type === "loan") return { error: "Statements can be imported into bank, cash, savings, digital wallet, investment or credit card accounts." };
  const active = ledger.categories.filter((c) => !c.archived_at);
  const defExpense = active.find((c) => c.id === req.defaultExpenseCategoryId && c.applies_to === "expense");
  const defIncome = active.find((c) => c.id === req.defaultIncomeCategoryId && c.applies_to === "income");
  if (!defExpense || !defIncome) return { error: "Choose default categories for money out and money in." };
  if (req.amountMode === "signed" ? req.columns.amount === null : req.columns.debit === null || req.columns.credit === null) {
    return { error: "Choose the amount column, or both the debit and credit columns." };
  }

  const byName = (type: string) => new Map(active.filter((c) => c.applies_to === type).map((c) => [c.name.trim().toLowerCase(), c.id]));
  const expenseCats = byName("expense");
  const incomeCats = byName("income");
  const lookup = rateLookup(supabase);
  const rateCache = new Map<string, Awaited<ReturnType<typeof lookup>>>();
  const cachedLookup: typeof lookup = async (f, t, d) => {
    const k = `${f}|${t}|${d}`;
    if (!rateCache.has(k)) rateCache.set(k, await lookup(f, t, d));
    return rateCache.get(k)!;
  };

  const skipped: { line: number; error: string }[] = [];
  const rows: TransactionRow[] = [];
  for (let i = 0; i < req.rows.length; i++) {
    const cells = req.rows[i];
    if (cells.every((c) => c.trim() === "")) continue;
    const m = mapImportRow(cells, i, req);
    if (!m.ok) {
      skipped.push({ line: m.line, error: m.error });
      continue;
    }
    // Card statements: a charge (money out) raises the balance owed, a payment in reduces it; both use the card as the account.
    const cats = m.kind === "expense" ? expenseCats : incomeCats;
    const categoryId = cats.get(m.categoryName.toLowerCase()) ?? (m.kind === "expense" ? defExpense.id : defIncome.id);
    const isCardCredit = wallet.type === "credit_card" && m.kind === "income";
    const built = await buildTransaction(
      {
        kind: isCardCredit ? "adjustment" : m.kind,
        occurredOn: m.occurredOn,
        description: m.description,
        amount: m.amount,
        currency: wallet.currency,
        fromWalletId: m.kind === "expense" ? wallet.id : "",
        toWalletId: m.kind === "income" ? wallet.id : "",
        adjustmentDirection: "increase",
        categoryId: isCardCredit ? "" : categoryId,
        notes: m.notes,
      },
      { wallets: [wallet], currencies: ledger.currencies, baseCurrency: ledger.baseCurrency, lookupRate: cachedLookup, today: ledger.today },
    );
    if (!built.ok) {
      const first = Object.values(built.errors).flat()[0] ?? "Row could not be read";
      skipped.push({ line: m.line, error: first });
      continue;
    }
    rows.push(built.row);
  }

  // Skip rows already recorded. Identical rows inside one statement are real (two equal POS charges),
  // so each existing match cancels out one incoming row rather than all of them.
  const hashes = [...new Set(rows.map((r) => r.dedupe_hash))];
  const existing = new Map<string, number>();
  for (let i = 0; i < hashes.length; i += 300) {
    const { data } = await supabase.from("transactions").select("dedupe_hash").eq("workspace_id", workspace.id).is("deleted_at", null).in("dedupe_hash", hashes.slice(i, i + 300));
    for (const d of data ?? []) existing.set(d.dedupe_hash, (existing.get(d.dedupe_hash) ?? 0) + 1);
  }
  const fresh = rows.filter((r) => {
    const n = existing.get(r.dedupe_hash) ?? 0;
    if (n > 0) {
      existing.set(r.dedupe_hash, n - 1);
      return false;
    }
    return true;
  });
  const duplicates = rows.length - fresh.length;

  const { data: batch, error: batchError } = await supabase
    .from("import_batches")
    .insert({
      workspace_id: workspace.id,
      file_name: req.fileName,
      row_count: req.rows.length,
      imported_count: 0,
      duplicate_count: duplicates,
      skipped_count: skipped.length,
      column_map: { ...req.columns, dateFormat: req.dateFormat, amountMode: req.amountMode, walletId: req.walletId },
    })
    .select("id")
    .single();
  if (batchError) return { error: "We could not start the import. Please try again." };

  if (fresh.length > 0) {
    // One insert, so the import either fully succeeds or leaves nothing behind.
    const { error } = await supabase
      .from("transactions")
      .insert(fresh.map((r) => ({ ...r, fx_rate: r.fx_rate as unknown as number, workspace_id: workspace.id, import_batch_id: batch.id })));
    if (error) {
      // The batch row stays with imported_count 0 as a record of the failed attempt.
      return { error: "We could not save the imported transactions. Nothing was imported. Please try again." };
    }
    await supabase.from("import_batches").update({ imported_count: fresh.length }).eq("id", batch.id);
  }
  await refreshBudgetAlerts();
  revalidatePath("/transactions");
  revalidatePath("/home");
  return { result: { batchId: batch.id, imported: fresh.length, duplicates, skipped: skipped.slice(0, 200) } };
}

/** Undo an import: soft-deletes every transaction it created. */
export async function undoImportAction(formData: FormData) {
  const { supabase, workspace } = await requireProfile();
  const id = z.string().uuid().safeParse(formData.get("batchId"));
  if (!id.success) redirect("/transactions");
  await supabase
    .from("transactions")
    .update({ deleted_at: new Date().toISOString() })
    .eq("workspace_id", workspace.id)
    .eq("import_batch_id", id.data)
    .is("deleted_at", null);
  await refreshBudgetAlerts();
  revalidatePath("/transactions");
  revalidatePath("/home");
  redirect("/transactions?notice=import-undone");
}
