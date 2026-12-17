import type { Metadata } from "next";
import Link from "next/link";
import { Alert, Card, PageHeader } from "@/components/ui";
import { requireProfile, getCurrencies } from "@/lib/auth/dal";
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
  const [currencies, { data: wallets }, { data: goals }] = await Promise.all([
    getCurrencies(),
    supabase.from("wallets").select("id, name, type, currency, opening_balance_minor").eq("workspace_id", workspace.id).is("archived_at", null).order("created_at"),
    supabase.from("goals").select("id, name, type, target_minor, currency, target_date").eq("workspace_id", workspace.id).eq("status", "active").order("created_at"),
  ]);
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
                    <p className="tabular text-sm font-semibold">{c ? formatMinor(w.opening_balance_minor, c) : w.opening_balance_minor}</p>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-sm text-muted">No accounts yet. <Link className="text-accent underline" href="/settings/wallets">Add one</Link>.</p>
          )}
          <p className="mt-3 text-xs text-muted">Balances shown are the opening balances you entered.</p>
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
