import type { Metadata } from "next";
import Link from "next/link";
import { Alert, Card, PageHeader } from "@/components/ui";
import { TRANSACTION_KINDS, type TransactionKind } from "@/lib/domain/transactions";
import { loadLedger } from "@/lib/ledger/server";
import { TransactionForm } from "../transaction-form";

export const metadata: Metadata = { title: "Add transaction" };

export default async function NewTransactionPage({ searchParams }: PageProps<"/transactions/new">) {
  const sp = await searchParams;
  const { wallets, categories, currencies, baseCurrency, today } = await loadLedger();
  const active = wallets.filter((w) => !w.archived_at);
  const kindParam = typeof sp.kind === "string" ? sp.kind : "";
  const kind = (TRANSACTION_KINDS.some((k) => k.value === kindParam) ? kindParam : "expense") as TransactionKind;
  const first = active.find((w) => w.type !== "loan" && w.type !== "credit_card") ?? active[0];

  return (
    <>
      <PageHeader title="Add transaction" description="Record money in, money out, or a move between your accounts." />
      {sp.notice === "added" && <div className="mb-4"><Alert tone="success">Saved. Add the next one.</Alert></div>}
      <Card>
        {active.length === 0 ? (
          <p className="text-sm text-muted">Add an account first. <Link className="text-accent underline" href="/settings/wallets">Add an account</Link>.</p>
        ) : (
          <TransactionForm
            wallets={active}
            categories={categories.filter((c) => !c.archived_at)}
            currencies={currencies}
            baseCurrency={baseCurrency}
            allowRepeat
            initial={{
              kind, occurredOn: today, description: "", amount: "", currency: first?.currency ?? baseCurrency,
              fromWalletId: kind === "income" || kind === "refund" ? "" : first?.id ?? "",
              toWalletId: kind === "income" || kind === "refund" ? first?.id ?? "" : "",
              adjustmentDirection: "increase", walletAmount: "", toAmount: "", fxRate: "", interest: "", categoryId: "",
              paymentMethod: "", essential: "", fixed: "", emergency: false, notes: "", tags: "",
            }}
          />
        )}
      </Card>
    </>
  );
}
