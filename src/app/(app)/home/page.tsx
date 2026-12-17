import type { Metadata } from "next";
import Link from "next/link";
import { Alert, Card, PageHeader } from "@/components/ui";
import { requireProfile, getCurrencies } from "@/lib/auth/dal";
import { todayIn } from "@/lib/dates";
import { formatMinor } from "@/lib/money";
import { GOAL_TYPES, WALLET_TYPES } from "@/lib/reference";

export const metadata: Metadata = { title: "Home" };

const NOTICES: Record<string, string> = {
  welcome: "Your account is set up.",
  "password-updated": "Your password has been updated.",
};

export default async function HomePage({ searchParams }: PageProps<"/home">) {
  const { profile, workspace, supabase } = await requireProfile();
  const sp = await searchParams;
  await supabase.rpc("run_due_recurring", { as_of: todayIn(profile.time_zone) });
  const [currencies, { data: wallets }, { data: balances }, { data: goals }, { data: recent }] = await Promise.all([
    getCurrencies(),
    supabase.from("wallets").select("id, name, type, currency, opening_balance_minor").eq("workspace_id", workspace.id).is("archived_at", null).order("created_at"),
    supabase.from("wallet_balances").select("wallet_id, balance_minor").eq("workspace_id", workspace.id),
    supabase.from("goals").select("id, name, type, target_minor, currency, target_date").eq("workspace_id", workspace.id).eq("status", "active").order("created_at"),
    supabase.from("transactions").select("id, kind, occurred_on, description, original_amount_minor, original_currency").eq("workspace_id", workspace.id).is("deleted_at", null).order("occurred_on", { ascending: false }).order("created_at", { ascending: false }).limit(5),
  ]);
  const balanceOf = new Map((balances ?? []).map((b) => [b.wallet_id, b.balance_minor]));
  const cur = new Map(currencies.map((c) => [c.code, c]));
  const typeLabel = new Map<string, string>(WALLET_TYPES.map((t) => [t.value, t.label]));
  const goalLabel = new Map<string, string>(GOAL_TYPES.map((t) => [t.value, t.label]));
  const notice = typeof sp.notice === "string" ? NOTICES[sp.notice] : undefined;
  const first = profile.full_name.split(" ")[0];

  return (
    <>
      <PageHeader title={first ? `Hello, ${first}` : "Hello"} description="Your accounts and goals at a glance." />
      {notice && <div className="mb-6"><Alert tone="success">{notice}</Alert></div>}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card aria-labelledby="accounts-h">
          <div className="mb-4 flex items-center justify-between">
            <h2 id="accounts-h" className="font-semibold">Accounts</h2>
            <Link href="/settings/wallets" className="text-sm font-medium text-accent hover:underline">Manage</Link>
          </div>
          {wallets && wallets.length > 0 ? (
            <ul className="divide-y divide-border">
              {wallets.map((w) => {
                const c = cur.get(w.currency);
                const liability = w.type === "loan" || w.type === "credit_card";
                return (
                  <li key={w.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div>
                      <p className="text-sm font-medium">{w.name}</p>
                      <p className="text-xs text-muted">{typeLabel.get(w.type)}{liability ? " · amount owed" : ""}</p>
                    </div>
                    <p className="tabular text-sm font-semibold">{(() => { const bal = balanceOf.get(w.id) ?? w.opening_balance_minor; return c ? formatMinor(bal ?? 0, c) : bal; })()}</p>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-sm text-muted">No accounts yet. <Link className="text-accent underline" href="/settings/wallets">Add one</Link>.</p>
          )}
          <p className="mt-3 text-xs text-muted">Balances include every transaction you have recorded.</p>
        </Card>
        <Card aria-labelledby="recent-h" className="lg:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <h2 id="recent-h" className="font-semibold">Recent transactions</h2>
            <Link href="/transactions/new" className="text-sm font-medium text-accent hover:underline">Add</Link>
          </div>
          {recent && recent.length > 0 ? (
            <ul className="divide-y divide-border">
              {recent.map((t) => {
                const c = cur.get(t.original_currency);
                const sign = t.kind === "expense" ? "−" : t.kind === "income" || t.kind === "refund" ? "+" : "";
                return (
                  <li key={t.id}>
                    <Link href={`/transactions/${t.id}`} className="flex items-center justify-between gap-3 py-2.5 hover:text-accent">
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium">{t.description}</span>
                        <span className="block text-xs text-muted">{new Date(t.occurred_on + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" })}</span>
                      </span>
                      <span className="tabular shrink-0 text-sm font-semibold">{sign}{c ? formatMinor(t.original_amount_minor, c) : t.original_amount_minor}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-sm text-muted">Nothing recorded yet. <Link className="text-accent underline" href="/transactions/new">Add your first transaction</Link> or <Link className="text-accent underline" href="/transactions/import">import a statement</Link>.</p>
          )}
          <Link href="/transactions" className="mt-3 inline-block text-sm font-medium text-accent hover:underline">See all transactions</Link>
        </Card>
        <Card aria-labelledby="goals-h">
          <h2 id="goals-h" className="mb-4 font-semibold">Goals</h2>
          {goals && goals.length > 0 ? (
            <ul className="divide-y divide-border">
              {goals.map((g) => {
                const c = cur.get(g.currency);
                return (
                  <li key={g.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div>
                      <p className="text-sm font-medium">{g.name}</p>
                      <p className="text-xs text-muted">{goalLabel.get(g.type)}{g.target_date ? ` · by ${new Date(g.target_date + "T00:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}` : ""}</p>
                    </div>
                    <p className="tabular text-sm font-semibold">{c ? formatMinor(g.target_minor, c) : g.target_minor}</p>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-sm text-muted">No goals yet.</p>
          )}
        </Card>
      </div>
    </>
  );
}
