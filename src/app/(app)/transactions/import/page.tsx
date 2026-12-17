import type { Metadata } from "next";
import Link from "next/link";
import { Card, PageHeader } from "@/components/ui";
import { loadLedger } from "@/lib/ledger/server";
import { Importer } from "./importer";

export const metadata: Metadata = { title: "Import transactions" };

export default async function ImportPage() {
  const { wallets, categories } = await loadLedger();
  const targets = wallets.filter((w) => !w.archived_at && w.type !== "loan");
  return (
    <>
      <PageHeader
        title="Import transactions"
        description="Bring in a bank statement or spreadsheet. Rows you have already recorded are skipped."
        actions={<Link href="/transactions" className="text-sm font-medium text-accent hover:underline">← All transactions</Link>}
      />
      {targets.length === 0 ? (
        <Card><p className="text-sm text-muted">Add an account first. <Link className="text-accent underline" href="/settings/wallets">Add an account</Link>.</p></Card>
      ) : (
        <Importer
          wallets={targets.map(({ id, name, currency, type }) => ({ id, name, currency, type }))}
          categories={categories.filter((c) => !c.archived_at).map(({ id, name, applies_to }) => ({ id, name, applies_to }))}
        />
      )}
    </>
  );
}
