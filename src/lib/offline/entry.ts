import { z } from "zod";

/** Kinds that can be recorded without a connection. Others need live exchange rates or links to existing records. */
export const OFFLINE_KINDS = [
  { value: "expense", label: "Expense" },
  { value: "income", label: "Income" },
  { value: "transfer", label: "Transfer between my accounts" },
] as const;

export type OfflineKind = (typeof OFFLINE_KINDS)[number]["value"];

/** A transaction typed while offline, waiting on this device until it can be sent. */
export const offlineEntrySchema = z.object({
  id: z.string().uuid(),
  ownerId: z.string().uuid(),
  createdAt: z.string().datetime(),
  kind: z.enum(["expense", "income", "transfer"]),
  occurredOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  description: z.string().trim().min(1).max(280),
  amount: z.string().trim().min(1).max(24),
  walletId: z.string().uuid(),
  toWalletId: z.string().uuid().or(z.literal("")).default(""),
  toAmount: z.string().trim().max(24).default(""),
  categoryId: z.string().uuid().or(z.literal("")).default(""),
  notes: z.string().trim().max(2000).default(""),
  /** Set on the device when the server refused the entry, so the person can see why and remove it. */
  error: z.string().max(300).optional(),
});

export type OfflineEntry = z.infer<typeof offlineEntrySchema>;

/** Accounts and categories cached on the device so the offline form can offer them. */
export type OfflineReference = {
  ownerId: string;
  savedAt: string;
  wallets: { id: string; name: string; currency: string }[];
  categories: { id: string; name: string; appliesTo: "income" | "expense" }[];
};

/**
 * Maps an offline entry to the input of the normal transaction builder, so offline entries go through
 * exactly the same validation and money rules as the online form. The amount is in the account's currency.
 */
export function toTransactionInput(entry: OfflineEntry, walletCurrency: (id: string) => string | undefined) {
  const primary = entry.walletId;
  const base = {
    kind: entry.kind,
    occurredOn: entry.occurredOn,
    description: entry.description,
    amount: entry.amount,
    currency: walletCurrency(primary) ?? "",
    categoryId: entry.kind === "transfer" ? "" : entry.categoryId,
    notes: entry.notes,
    tags: [] as string[],
  };
  if (entry.kind === "income") return { ...base, toWalletId: primary };
  if (entry.kind === "transfer") return { ...base, fromWalletId: primary, toWalletId: entry.toWalletId, toAmount: entry.toAmount };
  return { ...base, fromWalletId: primary };
}
