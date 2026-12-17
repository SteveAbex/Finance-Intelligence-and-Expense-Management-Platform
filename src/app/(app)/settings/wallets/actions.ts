"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireProfile, getCurrencies } from "@/lib/auth/dal";
import { parseMoneyToMinor, MoneyParseError } from "@/lib/money";
import { fieldErrors, isRealDate, walletSchema, type FieldErrors } from "@/lib/validation";
import { echo, type ActionState } from "@/lib/action-state";

const FIELDS = ["name", "type", "currency", "openingBalance", "openingDate", "institution", "monthlyRepayment", "interestRatePct"];

type Parsed = { errors: FieldErrors } | { row: { name: string; type: string; currency: string; opening_balance_minor: number; opening_date: string; institution: string | null; monthly_repayment_minor: number | null; interest_rate_pct: number | null } };

async function parseWallet(formData: FormData): Promise<Parsed> {
  const parsed = walletSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { errors: fieldErrors(parsed.error) }
  const w = parsed.data;
  if (!isRealDate(w.openingDate)) return { errors: { openingDate: ["Choose a valid date"] } }
  const currency = (await getCurrencies()).find((c) => c.code === w.currency);
  if (!currency) return { errors: { currency: ["Choose a supported currency"] } }
  const liability = w.type === "loan" || w.type === "credit_card";
  try {
    return {
      row: {
        name: w.name,
        type: w.type,
        currency: w.currency,
        opening_balance_minor: Number(parseMoneyToMinor(w.openingBalance || "0", currency.minor_units, { allowNegative: !liability })),
        opening_date: w.openingDate,
        institution: w.institution || null,
        monthly_repayment_minor: liability && w.monthlyRepayment ? Number(parseMoneyToMinor(w.monthlyRepayment, currency.minor_units)) : null,
        interest_rate_pct: liability && w.interestRatePct !== "" ? Number(w.interestRatePct) : null,
      },
    }
  } catch (e) {
    const msg = e instanceof MoneyParseError ? e.message : "Enter a valid amount";
    return { errors: { openingBalance: [msg] } }
  }
}

function dbError(code: string | undefined): ActionState {
  if (code === "23505") return { fieldErrors: { name: ["You already have an account with this name"] } };
  return { error: "We could not save this account. Please try again." };
}

export async function createWalletAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase, workspace } = await requireProfile();
  const result = await parseWallet(formData);
  if ("errors" in result) return { fieldErrors: result.errors, values: echo(formData, FIELDS) };
  const { error } = await supabase.from("wallets").insert({ ...result.row, workspace_id: workspace.id });
  if (error) return { ...dbError(error.code), values: echo(formData, FIELDS) };
  revalidatePath("/settings/wallets");
  return { success: `Added ${result.row.name}.` };
}

const idSchema = z.string().uuid();

export async function updateWalletAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase } = await requireProfile();
  const id = idSchema.safeParse(formData.get("id"));
  if (!id.success) return { error: "Account not found." };
  const result = await parseWallet(formData);
  if ("errors" in result) return { fieldErrors: result.errors, values: echo(formData, FIELDS) };
  const { data, error } = await supabase.from("wallets").update(result.row).eq("id", id.data).select("id");
  if (error) return { ...dbError(error.code), values: echo(formData, FIELDS) };
  if (!data?.length) return { error: "Account not found." };
  revalidatePath("/settings/wallets");
  return { success: "Saved." };
}

export async function setWalletArchivedAction(formData: FormData) {
  const { supabase } = await requireProfile();
  const id = idSchema.parse(formData.get("id"));
  const archive = formData.get("archive") === "1";
  await supabase.from("wallets").update({ archived_at: archive ? new Date().toISOString() : null }).eq("id", id);
  revalidatePath("/settings/wallets");
}

export async function deleteWalletAction(formData: FormData) {
  const { supabase } = await requireProfile();
  const id = idSchema.parse(formData.get("id"));
  await supabase.from("wallets").delete().eq("id", id);
  revalidatePath("/settings/wallets");
}
