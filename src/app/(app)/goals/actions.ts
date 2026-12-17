"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { echo, type ActionState } from "@/lib/action-state";
import { loadLedger } from "@/lib/ledger/server";
import { MoneyParseError, parseMoneyToMinor } from "@/lib/money";
import { fieldErrors, goalSchema, isRealDate, moneyInput } from "@/lib/validation";

const FIELDS = ["name", "type", "target", "currency", "targetDate", "contributionFrequency", "linkedWalletId", "starting"];
const idSchema = z.string().uuid();

const fullGoalSchema = goalSchema.extend({
  currency: z.string().regex(/^[A-Z]{3}$/, "Choose a currency"),
  linkedWalletId: z.union([z.literal(""), z.string().uuid()]).default(""),
  starting: moneyInput.optional().default(""),
});

function done() {
  revalidatePath("/goals");
  revalidatePath("/home");
}

export async function saveGoalAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase, workspace, currencies, wallets, today } = await loadLedger();
  const values = echo(formData, FIELDS);
  const parsed = fullGoalSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error), values };
  const g = parsed.data;
  const id = formData.get("id");
  const editing = typeof id === "string" && id ? idSchema.safeParse(id) : null;
  if (editing && !editing.success) return { error: "Goal not found." };
  const cur = currencies.find((c) => c.code === g.currency);
  if (!cur) return { fieldErrors: { currency: ["Choose a supported currency"] }, values };
  if (g.targetDate && !isRealDate(g.targetDate)) return { fieldErrors: { targetDate: ["Choose a valid date"] }, values };
  if (g.targetDate && g.targetDate <= today && !editing) return { fieldErrors: { targetDate: ["Choose a date in the future"] }, values };
  if (g.linkedWalletId) {
    const w = wallets.find((x) => x.id === g.linkedWalletId);
    if (!w) return { fieldErrors: { linkedWalletId: ["Choose one of your accounts"] }, values };
    if (w.currency !== g.currency) return { fieldErrors: { linkedWalletId: [`This account is in ${w.currency}; the goal is in ${g.currency}`] }, values };
  }
  let target: bigint;
  let starting = 0n;
  try {
    target = parseMoneyToMinor(g.target, cur.minor_units);
    if (target <= 0n) return { fieldErrors: { target: ["Target must be more than zero"] }, values };
  } catch (e) {
    return { fieldErrors: { target: [e instanceof MoneyParseError ? e.message : "Enter a valid amount"] }, values };
  }
  try {
    if (g.starting.trim()) starting = parseMoneyToMinor(g.starting, cur.minor_units);
  } catch (e) {
    return { fieldErrors: { starting: [e instanceof MoneyParseError ? e.message : "Enter a valid amount"] }, values };
  }
  const row = {
    name: g.name, type: g.type, target_minor: Number(target), currency: g.currency, target_date: g.targetDate || null,
    contribution_frequency: g.contributionFrequency, linked_wallet_id: g.linkedWalletId || null, starting_minor: Number(starting),
  };
  const { error } = editing
    ? await supabase.from("goals").update(row).eq("id", editing.data)
    : await supabase.from("goals").insert({ ...row, workspace_id: workspace.id });
  if (error) return { error: error.code === "23514" ? error.message : "We could not save this goal. Please try again.", values };
  done();
  return { success: editing ? "Goal saved." : `Added ${g.name}.` };
}

const contributionSchema = z.object({
  goalId: z.string().uuid(),
  amount: moneyInput.refine((v) => v.trim() !== "", "Enter an amount"),
  direction: z.enum(["add", "withdraw"]).default("add"),
  occurredOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date"),
  note: z.string().trim().max(200).optional().default(""),
});

export async function addContributionAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase, workspace, currencies, today } = await loadLedger();
  const values = echo(formData, ["amount", "direction", "occurredOn", "note"]);
  const parsed = contributionSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error), values };
  const c = parsed.data;
  if (!isRealDate(c.occurredOn) || c.occurredOn > today) return { fieldErrors: { occurredOn: ["Choose today or an earlier date"] }, values };
  const { data: goal } = await supabase.from("goals").select("id, currency, linked_wallet_id").eq("id", c.goalId).maybeSingle();
  if (!goal) return { error: "Goal not found." };
  if (goal.linked_wallet_id) return { error: "This goal follows its linked account. Record a savings contribution to that account instead." };
  const units = currencies.find((x) => x.code === goal.currency)?.minor_units ?? 2;
  let amt: bigint;
  try {
    amt = parseMoneyToMinor(c.amount, units);
    if (amt <= 0n) return { fieldErrors: { amount: ["Amount must be more than zero"] }, values };
  } catch (e) {
    return { fieldErrors: { amount: [e instanceof MoneyParseError ? e.message : "Enter a valid amount"] }, values };
  }
  const { error } = await supabase.from("goal_contributions").insert({
    workspace_id: workspace.id, goal_id: goal.id, occurred_on: c.occurredOn,
    amount_minor: Number(c.direction === "withdraw" ? -amt : amt), note: c.note || null,
  });
  if (error) return { error: "We could not save this contribution. Please try again.", values };
  done();
  return { success: c.direction === "withdraw" ? "Withdrawal recorded." : "Contribution added." };
}

export async function deleteContributionAction(formData: FormData) {
  const { supabase } = await loadLedger();
  const id = idSchema.safeParse(formData.get("id"));
  if (!id.success) return;
  await supabase.from("goal_contributions").delete().eq("id", id.data);
  done();
}

export async function setGoalStatusAction(formData: FormData) {
  const { supabase } = await loadLedger();
  const id = idSchema.safeParse(formData.get("id"));
  const status = z.enum(["active", "paused", "abandoned", "achieved"]).safeParse(formData.get("status"));
  if (!id.success || !status.success) return;
  await supabase.from("goals").update({ status: status.data, achieved_at: status.data === "achieved" ? new Date().toISOString() : null }).eq("id", id.data);
  done();
}

export async function deleteGoalAction(formData: FormData) {
  const { supabase } = await loadLedger();
  const id = idSchema.safeParse(formData.get("id"));
  if (!id.success) return;
  await supabase.from("goals").delete().eq("id", id.data);
  done();
}
