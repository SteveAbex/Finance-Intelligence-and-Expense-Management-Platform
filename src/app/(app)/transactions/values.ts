import { minorToInput } from "@/lib/money";
import type { TransactionKind } from "@/lib/domain/transactions";
import type { Database } from "@/lib/database.types";
import type { TransactionFormValues } from "./transaction-form";

type Row = Database["public"]["Tables"]["transactions"]["Row"];
type Cur = { code: string; minor_units: number };
type Wallet = { id: string; currency: string };

const tri = (b: boolean | null): "" | "yes" | "no" => (b === null ? "" : b ? "yes" : "no");

/** Turns a stored transaction back into form values for editing. */
export function rowToFormValues(t: Row, tags: string[], currencies: Cur[], wallets: Wallet[]): TransactionFormValues {
  const cur = new Map(currencies.map((c) => [c.code, c]));
  const wal = new Map(wallets.map((w) => [w.id, w]));
  const units = (code: string | undefined) => cur.get(code ?? "")?.minor_units ?? 2;
  const from = t.from_wallet_id ? wal.get(t.from_wallet_id) : undefined;
  const to = t.to_wallet_id ? wal.get(t.to_wallet_id) : undefined;
  const primary = from ?? to;
  const primaryMinor = from ? t.from_amount_minor : t.to_amount_minor;
  return {
    id: t.id,
    kind: t.kind as TransactionKind,
    occurredOn: t.occurred_on,
    description: t.description,
    amount: minorToInput(t.original_amount_minor, units(t.original_currency)),
    currency: t.original_currency,
    fromWalletId: t.from_wallet_id ?? "",
    toWalletId: t.to_wallet_id ?? "",
    adjustmentDirection: t.from_wallet_id ? "decrease" : "increase",
    walletAmount: primary && primary.currency !== t.original_currency && primaryMinor !== null ? minorToInput(primaryMinor, units(primary.currency)) : "",
    toAmount: from && to && from.currency !== to.currency && t.to_amount_minor !== null ? minorToInput(t.to_amount_minor, units(to.currency)) : "",
    fxRate: t.fx_rate_source === "user_override" ? String(t.fx_rate) : "",
    interest: t.interest_minor ? minorToInput(t.interest_minor, units(from?.currency)) : "",
    categoryId: t.category_id ?? "",
    paymentMethod: t.payment_method ?? "",
    essential: tri(t.is_essential),
    fixed: tri(t.is_fixed),
    emergency: t.is_emergency,
    notes: t.notes ?? "",
    tags: tags.join(", "),
  };
}

/** Money direction from the user's point of view, used for signs and colours in lists. */
export function direction(kind: string): "in" | "out" | "move" {
  if (kind === "income" || kind === "refund" || kind === "debt_drawdown") return "in";
  if (kind === "expense") return "out";
  return "move";
}
