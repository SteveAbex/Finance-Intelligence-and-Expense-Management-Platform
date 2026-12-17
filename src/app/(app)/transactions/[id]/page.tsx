import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Alert, Card, PageHeader } from "@/components/ui";
import { SubmitButton } from "@/components/ui/submit-button";
import { loadLedger } from "@/lib/ledger/server";
import { formatMinor } from "@/lib/money";
import { deleteTransactionAction, stopRecurringAction } from "../actions";
import { TransactionForm } from "../transaction-form";
import { rowToFormValues } from "../values";
import { deleteReceiptAction } from "./receipt-actions";
import { ReceiptUpload } from "./receipt-upload";

export const metadata: Metadata = { title: "Transaction" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const FX_SOURCE: Record<string, string> = {
  same_currency: "same currency",
  daily_table: "daily rate",
  user_override: "rate you entered",
  derived: "from the account amounts",
};

export default async function TransactionPage({ params, searchParams }: PageProps<"/transactions/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  if (!UUID.test(id)) notFound();
  const { supabase, workspace, wallets, categories, currencies, baseCurrency } = await loadLedger();
  const { data: t } = await supabase.from("transactions").select("*").eq("id", id).eq("workspace_id", workspace.id).is("deleted_at", null).maybeSingle();
  if (!t) notFound();

  const [{ data: tagRows }, { data: attachments }, { data: rule }] = await Promise.all([
    supabase.from("transaction_tags").select("tag_id").eq("transaction_id", id),
    supabase.from("attachments").select("id, file_name, mime_type, size_bytes, created_at").eq("transaction_id", id).order("created_at"),
    t.recurring_rule_id
      ? supabase.from("recurring_rules").select("id, frequency, interval_count, next_run_on, ends_on, paused_at").eq("id", t.recurring_rule_id).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  const tagIds = (tagRows ?? []).map((r) => r.tag_id);
  const { data: tags } = tagIds.length ? await supabase.from("tags").select("name").in("id", tagIds) : { data: [] as { name: string }[] };

  // Keep accounts and categories this transaction already uses selectable even if archived.
  const usable = wallets.filter((w) => !w.archived_at || w.id === t.from_wallet_id || w.id === t.to_wallet_id);
  const cats = categories.filter((c) => !c.archived_at || c.id === t.category_id);
  const base = currencies.find((c) => c.code === t.base_currency);

  return (
    <>
      <PageHeader title="Edit transaction" description={t.description} actions={<Link href="/transactions" className="text-sm font-medium text-accent hover:underline">← All transactions</Link>} />
      {sp.notice === "stopped" && <div className="mb-4"><Alert tone="success">This transaction will no longer repeat.</Alert></div>}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <TransactionForm
            wallets={usable}
            categories={cats}
            currencies={currencies}
            baseCurrency={baseCurrency}
            allowRepeat={false}
            initial={rowToFormValues(t, (tags ?? []).map((x) => x.name), currencies, wallets)}
          />
        </Card>
        <div className="flex flex-col gap-6">
          <Card aria-labelledby="details-h">
            <h2 id="details-h" className="mb-3 font-semibold">Details</h2>
            <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
              <dt className="text-muted">Value in {t.base_currency}</dt>
              <dd className="tabular text-right font-medium">{base ? formatMinor(t.base_amount_minor, base) : t.base_amount_minor}</dd>
              {t.original_currency !== t.base_currency && (
                <>
                  <dt className="text-muted">Rate used</dt>
                  <dd className="tabular text-right">{t.fx_rate} ({FX_SOURCE[t.fx_rate_source] ?? t.fx_rate_source})</dd>
                </>
              )}
              <dt className="text-muted">Recorded</dt>
              <dd className="text-right">{new Date(t.created_at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</dd>
              {t.import_batch_id && (<><dt className="text-muted">Source</dt><dd className="text-right">Imported</dd></>)}
            </dl>
          </Card>

          {rule && (
            <Card aria-labelledby="repeat-h">
              <h2 id="repeat-h" className="mb-2 font-semibold">Repeats</h2>
              {rule.paused_at ? (
                <p className="text-sm text-muted">Stopped. No new copies will be added.</p>
              ) : (
                <>
                  <p className="text-sm text-muted">
                    Every {rule.interval_count > 1 ? `${rule.interval_count} ` : ""}{{ daily: "day", weekly: "week", monthly: "month", yearly: "year" }[rule.frequency]}{rule.interval_count > 1 ? "s" : ""}.
                    Next on {rule.next_run_on}{rule.ends_on ? `, until ${rule.ends_on}` : ""}. Edits here change this occurrence only.
                  </p>
                  <form action={stopRecurringAction} className="mt-3">
                    <input type="hidden" name="ruleId" value={rule.id} />
                    <input type="hidden" name="id" value={t.id} />
                    <SubmitButton variant="secondary" pendingText="Stopping…">Stop repeating</SubmitButton>
                  </form>
                </>
              )}
            </Card>
          )}

          <Card aria-labelledby="receipts-h">
            <h2 id="receipts-h" className="mb-3 font-semibold">Receipts</h2>
            {attachments && attachments.length > 0 && (
              <ul className="mb-4 divide-y divide-border text-sm">
                {attachments.map((a) => (
                  <li key={a.id} className="flex items-center justify-between gap-2 py-2">
                    <a href={`/api/receipts/${a.id}`} className="min-w-0 truncate font-medium text-accent hover:underline">{a.file_name}</a>
                    <form action={deleteReceiptAction}>
                      <input type="hidden" name="id" value={a.id} />
                      <SubmitButton variant="ghost" pendingText="Removing…" aria-label={`Remove ${a.file_name}`}>Remove</SubmitButton>
                    </form>
                  </li>
                ))}
              </ul>
            )}
            <ReceiptUpload transactionId={t.id} />
          </Card>

          <Card aria-labelledby="delete-h">
            <h2 id="delete-h" className="mb-2 font-semibold">Delete</h2>
            <p className="mb-3 text-sm text-muted">You can undo this straight after.</p>
            <form action={deleteTransactionAction}>
              <input type="hidden" name="id" value={t.id} />
              <SubmitButton variant="danger" pendingText="Deleting…">Delete transaction</SubmitButton>
            </form>
          </Card>
        </div>
      </div>
    </>
  );
}
