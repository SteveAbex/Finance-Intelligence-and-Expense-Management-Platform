import type { Metadata } from "next";
import { Card, PageHeader } from "@/components/ui";
import { requireProfile, getCurrencies } from "@/lib/auth/dal";
import { formatMinor, minorToInput } from "@/lib/money";
import { todayIn } from "@/lib/dates";
import { WALLET_TYPES } from "@/lib/reference";
import { WalletForm } from "./wallet-form";
import { WalletRow } from "./wallet-row";

export const metadata: Metadata = { title: "Accounts" };

export default async function WalletsPage() {
  const { supabase, workspace, profile } = await requireProfile();
  const [currencies, { data: wallets }] = await Promise.all([
    getCurrencies(),
    supabase.from("wallets").select("*").eq("workspace_id", workspace.id).order("archived_at", { nullsFirst: true }).order("created_at"),
  ]);
  const cur = new Map(currencies.map((c) => [c.code, c]));
  const label = new Map<string, string>(WALLET_TYPES.map((t) => [t.value, t.label]));
  const today = todayIn(profile.time_zone);
  return (
    <>
      <PageHeader title="Accounts and wallets" description="Cash, bank accounts, savings, digital wallets, cards and loans." />
      <Card className="mb-6">
        <h2 className="mb-4 font-semibold">Add an account</h2>
        <WalletForm currencies={currencies} initial={{ name: "", type: "bank", currency: profile.base_currency ?? "NGN", openingBalance: "", openingDate: today, institution: "", monthlyRepayment: "", interestRatePct: "" }} />
      </Card>
      <Card>
        <h2 className="mb-2 font-semibold">Your accounts</h2>
        {wallets && wallets.length > 0 ? (
          <ul className="divide-y divide-border">
            {wallets.map((w) => {
              const c = cur.get(w.currency)!;
              return (
                <WalletRow key={w.id} currencies={currencies} archived={!!w.archived_at}
                  label={`${label.get(w.type)}${w.type === "loan" || w.type === "credit_card" ? " · amount owed" : ""}`}
                  balance={formatMinor(w.opening_balance_minor, c)}
                  values={{
                    id: w.id, name: w.name, type: w.type, currency: w.currency,
                    openingBalance: minorToInput(w.opening_balance_minor, c.minor_units), openingDate: w.opening_date,
                    institution: w.institution ?? "",
                    monthlyRepayment: w.monthly_repayment_minor != null ? minorToInput(w.monthly_repayment_minor, c.minor_units) : "",
                    interestRatePct: w.interest_rate_pct != null ? String(w.interest_rate_pct) : "",
                  }} />
              );
            })}
          </ul>
        ) : (
          <p className="text-sm text-muted">No accounts yet.</p>
        )}
      </Card>
    </>
  );
}
