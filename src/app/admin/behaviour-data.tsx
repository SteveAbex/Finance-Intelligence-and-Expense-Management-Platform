import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Select } from "@/components/ui";
import type { Database } from "@/lib/database.types";
import { parsePeriod, type Behaviour } from "@/lib/domain/admin";
import { COUNTRIES, EMPLOYMENT_STATUSES, INCOME_FREQUENCIES, WALLET_TYPES } from "@/lib/reference";
import { PeriodForm } from "./period-form";
import { todayUtc } from "./shared";

type SP = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (typeof v === "string" && v.length > 0 && v.length <= 40 ? v : null);

const SEGMENTS = [
  ...EMPLOYMENT_STATUSES.map((e) => ({ value: `employment:${e.value}`, label: `Work: ${e.label}` })),
  ...INCOME_FREQUENCIES.map((f) => ({ value: `income:${f.value}`, label: `Paid: ${f.label}` })),
];

/** Reads and validates the filters; only known values reach the database. */
export function behaviourFilters(sp: SP, currencies: string[]) {
  const { from, to } = parsePeriod(sp.from, sp.to, todayUtc());
  const country = COUNTRIES.some((c) => c.code === one(sp.country)) ? one(sp.country) : null;
  const currency = currencies.includes(one(sp.currency) ?? "") ? one(sp.currency) : null;
  const segment = SEGMENTS.some((s) => s.value === one(sp.segment)) ? one(sp.segment) : null;
  const walletType = WALLET_TYPES.some((w) => w.value === one(sp.wallet)) ? one(sp.wallet) : null;
  return { from, to, country, currency, segment, walletType };
}

export async function loadBehaviour(supabase: SupabaseClient<Database>, sp: SP) {
  const { data: cur } = await supabase.from("currencies").select("code").order("code");
  const currencies = (cur ?? []).map((c) => c.code);
  const f = behaviourFilters(sp, currencies);
  const { data, error } = await supabase.rpc("admin_behaviour", {
    p_from: f.from, p_to: f.to, p_country: f.country ?? undefined, p_currency: f.currency ?? undefined,
    p_segment: f.segment ?? undefined, p_wallet_type: f.walletType ?? undefined,
  });
  if (error || !data) throw new Error("Could not load behaviour analytics");
  return { filters: f, currencies, behaviour: data as unknown as Behaviour };
}

export function BehaviourFilterForm({ filters: f, currencies }: { filters: ReturnType<typeof behaviourFilters>; currencies: string[] }) {
  const sel = "w-44";
  return (
    <PeriodForm from={f.from} to={f.to}>
      <div className="flex flex-col gap-1 text-sm font-medium"><label htmlFor="f-country">Country</label>
        <Select id="f-country" name="country" defaultValue={f.country ?? ""} className={sel}><option value="">All countries</option>{COUNTRIES.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</Select></div>
      <div className="flex flex-col gap-1 text-sm font-medium"><label htmlFor="f-currency">Currency</label>
        <Select id="f-currency" name="currency" defaultValue={f.currency ?? ""} className={sel}><option value="">All currencies</option>{currencies.map((c) => <option key={c} value={c}>{c}</option>)}</Select></div>
      <div className="flex flex-col gap-1 text-sm font-medium"><label htmlFor="f-segment">User group</label>
        <Select id="f-segment" name="segment" defaultValue={f.segment ?? ""} className={sel}><option value="">Everyone</option>{SEGMENTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</Select></div>
      <div className="flex flex-col gap-1 text-sm font-medium"><label htmlFor="f-wallet">Account type</label>
        <Select id="f-wallet" name="wallet" defaultValue={f.walletType ?? ""} className={sel}><option value="">Any</option>{WALLET_TYPES.map((w) => <option key={w.value} value={w.value}>{w.label}</option>)}</Select></div>
    </PeriodForm>
  );
}
