import type { Metadata } from "next";
import Link from "next/link";
import { Alert, Card, Input, PageHeader, Select, cx } from "@/components/ui";
import { SubmitButton } from "@/components/ui/submit-button";
import { TRANSACTION_KINDS } from "@/lib/domain/transactions";
import { loadLedger } from "@/lib/ledger/server";
import { formatMinor } from "@/lib/money";
import { isRealDate } from "@/lib/validation";
import { restoreTransactionAction } from "./actions";
import { direction } from "./values";

export const metadata: Metadata = { title: "Transactions" };

const PAGE_SIZE = 50;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const NOTICES: Record<string, string> = {
  added: "Transaction saved.",
  saved: "Changes saved.",
  restored: "Transaction restored.",
  "import-undone": "Import undone. Those transactions have been removed.",
};

function param(sp: Record<string, string | string[] | undefined>, key: string) {
  const v = sp[key];
  return typeof v === "string" ? v : "";
}

export default async function TransactionsPage({ searchParams }: PageProps<"/transactions">) {
  const sp = await searchParams;
  const { supabase, workspace, wallets, categories, currencies, today } = await loadLedger();

  // Post any recurring transactions that have fallen due (the daily scheduler does this too once deployed).
  await supabase.rpc("run_due_recurring", { as_of: today });

  const q = param(sp, "q").trim().slice(0, 80);
  const kind = param(sp, "kind");
  const wallet = param(sp, "wallet");
  const category = param(sp, "category");
  const tag = param(sp, "tag");
  const from = param(sp, "from");
  const to = param(sp, "to");
  const page = Math.max(1, Math.min(1000, Number(param(sp, "page")) || 1));

  const { data: allTags } = await supabase.from("tags").select("id, name").eq("workspace_id", workspace.id).order("name");

  let query = supabase
    .from("transactions")
    .select("id, kind, status, occurred_on, description, from_wallet_id, to_wallet_id, category_id, original_amount_minor, original_currency, base_amount_minor, base_currency, recurring_rule_id, import_batch_id", { count: "exact" })
    .eq("workspace_id", workspace.id)
    .is("deleted_at", null);
  if (q) {
    // Strip characters that have meaning in PostgREST filter syntax or LIKE patterns.
    const safe = q.replace(/[,()%*\\_.:"']/g, " ").trim();
    if (safe) query = query.or(`description.ilike.%${safe}%,notes.ilike.%${safe}%`);
  }
  if (TRANSACTION_KINDS.some((k) => k.value === kind)) query = query.eq("kind", kind);
  if (UUID.test(wallet)) query = query.or(`from_wallet_id.eq.${wallet},to_wallet_id.eq.${wallet}`);
  if (UUID.test(category)) {
    const ids = [category, ...categories.filter((c) => c.parent_id === category).map((c) => c.id)];
    query = query.in("category_id", ids);
  }
  if (UUID.test(tag)) {
    const { data: tagged } = await supabase.from("transaction_tags").select("transaction_id").eq("tag_id", tag).limit(5000);
    query = query.in("id", (tagged ?? []).map((t) => t.transaction_id).concat(["00000000-0000-0000-0000-000000000000"]));
  }
  if (isRealDate(from)) query = query.gte("occurred_on", from);
  if (isRealDate(to)) query = query.lte("occurred_on", to);

  const start = (page - 1) * PAGE_SIZE;
  const { data: rows, count, error } = await query
    .order("occurred_on", { ascending: false })
    .order("created_at", { ascending: false })
    .range(start, start + PAGE_SIZE - 1);

  const ids = (rows ?? []).map((r) => r.id);
  const { data: txnTags } = ids.length
    ? await supabase.from("transaction_tags").select("transaction_id, tag_id").in("transaction_id", ids)
    : { data: [] as { transaction_id: string; tag_id: string }[] };
  const tagName = new Map((allTags ?? []).map((t) => [t.id, t.name]));
  const tagsFor = new Map<string, string[]>();
  for (const t of txnTags ?? []) tagsFor.set(t.transaction_id, [...(tagsFor.get(t.transaction_id) ?? []), tagName.get(t.tag_id) ?? ""]);

  const cur = new Map(currencies.map((c) => [c.code, c]));
  const walletName = new Map(wallets.map((w) => [w.id, w.name]));
  const catName = new Map(categories.map((c) => [c.id, c.name]));
  const kindLabel = new Map<string, string>(TRANSACTION_KINDS.map((k) => [k.value, k.label]));
  const notice = NOTICES[param(sp, "notice")];
  const deletedId = UUID.test(param(sp, "deleted")) ? param(sp, "deleted") : "";
  const total = count ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const filtered = Boolean(q || kind || wallet || category || tag || from || to);

  const linkWith = (patch: Record<string, string>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ q, kind, wallet, category, tag, from, to, page: String(page), ...patch })) if (v && !(k === "page" && v === "1")) p.set(k, v);
    const s = p.toString();
    return s ? `/transactions?${s}` : "/transactions";
  };
  const exportQuery = new URLSearchParams(Object.entries({ q, kind, wallet, category, tag, from, to }).filter(([, v]) => v)).toString();

  // Group rows by date for a statement-style list.
  const groups: { date: string; items: NonNullable<typeof rows> }[] = [];
  for (const r of rows ?? []) {
    const g = groups[groups.length - 1];
    if (g && g.date === r.occurred_on) g.items.push(r);
    else groups.push({ date: r.occurred_on, items: [r] });
  }

  return (
    <>
      <PageHeader
        title="Transactions"
        description="Everything you have recorded, newest first."
        actions={
          <div className="flex flex-wrap gap-2">
            <Link href="/transactions/import" className="inline-flex min-h-11 items-center rounded-lg border border-border bg-surface px-4 text-sm font-semibold hover:bg-surface-2">Import</Link>
            <Link href="/transactions/new" className="inline-flex min-h-11 items-center rounded-lg bg-accent px-4 text-sm font-semibold text-white hover:bg-accent-strong dark:text-black">Add transaction</Link>
          </div>
        }
      />
      {notice && <div className="mb-4"><Alert tone="success">{notice}</Alert></div>}
      {deletedId && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-surface-2 px-4 py-3 text-sm" role="status">
          <span>Transaction deleted.</span>
          <form action={restoreTransactionAction}>
            <input type="hidden" name="id" value={deletedId} />
            <SubmitButton variant="secondary" pendingText="Restoring…">Undo</SubmitButton>
          </form>
        </div>
      )}
      {error && <div className="mb-4"><Alert tone="error">We could not load your transactions. Please refresh the page.</Alert></div>}

      <Card className="mb-4">
        <form method="get" action="/transactions" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" role="search" aria-label="Filter transactions">
          <div className="sm:col-span-2">
            <label htmlFor="f-q" className="mb-1.5 block text-sm font-medium">Search</label>
            <Input id="f-q" name="q" type="search" defaultValue={q} placeholder="Description or notes" maxLength={80} />
          </div>
          <div>
            <label htmlFor="f-kind" className="mb-1.5 block text-sm font-medium">Type</label>
            <Select id="f-kind" name="kind" defaultValue={kind}>
              <option value="">All types</option>
              {TRANSACTION_KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
            </Select>
          </div>
          <div>
            <label htmlFor="f-wallet" className="mb-1.5 block text-sm font-medium">Account</label>
            <Select id="f-wallet" name="wallet" defaultValue={wallet}>
              <option value="">All accounts</option>
              {wallets.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
            </Select>
          </div>
          <div>
            <label htmlFor="f-cat" className="mb-1.5 block text-sm font-medium">Category</label>
            <Select id="f-cat" name="category" defaultValue={category}>
              <option value="">All categories</option>
              {categories.filter((c) => !c.parent_id).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          </div>
          <div>
            <label htmlFor="f-tag" className="mb-1.5 block text-sm font-medium">Tag</label>
            <Select id="f-tag" name="tag" defaultValue={tag}>
              <option value="">All tags</option>
              {(allTags ?? []).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </Select>
          </div>
          <div>
            <label htmlFor="f-from" className="mb-1.5 block text-sm font-medium">From</label>
            <Input id="f-from" name="from" type="date" defaultValue={from} />
          </div>
          <div>
            <label htmlFor="f-to" className="mb-1.5 block text-sm font-medium">To</label>
            <Input id="f-to" name="to" type="date" defaultValue={to} />
          </div>
          <div className="flex flex-wrap items-end gap-2 sm:col-span-2 lg:col-span-4">
            <button type="submit" className="inline-flex min-h-11 items-center rounded-lg bg-accent px-4 text-sm font-semibold text-white hover:bg-accent-strong dark:text-black">Apply filters</button>
            {filtered && <Link href="/transactions" className="inline-flex min-h-11 items-center px-3 text-sm font-semibold text-muted hover:text-text">Clear</Link>}
            <span className="ml-auto flex gap-2 text-sm">
              <a className="inline-flex min-h-11 items-center font-medium text-accent hover:underline" href={`/api/transactions/export?format=csv${exportQuery ? `&${exportQuery}` : ""}`}>Export CSV</a>
              <a className="inline-flex min-h-11 items-center font-medium text-accent hover:underline" href={`/api/transactions/export?format=xlsx${exportQuery ? `&${exportQuery}` : ""}`}>Export Excel</a>
            </span>
          </div>
        </form>
      </Card>

      <p className="mb-2 text-sm text-muted" aria-live="polite">{total === 0 ? "No transactions found." : `${total.toLocaleString("en-NG")} transaction${total === 1 ? "" : "s"}`}</p>

      {groups.length === 0 ? (
        <Card>
          <p className="text-sm text-muted">
            {filtered ? "Nothing matches these filters." : "You have not recorded any transactions yet."}{" "}
            <Link href="/transactions/new" className="text-accent underline">Add a transaction</Link> or <Link href="/transactions/import" className="text-accent underline">import a statement</Link>.
          </p>
        </Card>
      ) : (
        <div className="flex flex-col gap-4">
          {groups.map((g) => (
            <section key={g.date} aria-label={g.date}>
              <h2 className="mb-1 px-1 text-xs font-semibold uppercase tracking-wide text-muted">
                {new Date(g.date + "T00:00:00Z").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}
              </h2>
              <ul className="divide-y divide-border rounded-xl border border-border bg-surface">
                {g.items.map((t) => {
                  const dir = direction(t.kind);
                  const c = cur.get(t.original_currency);
                  const amount = c ? formatMinor(t.original_amount_minor, c) : String(t.original_amount_minor);
                  const b = cur.get(t.base_currency);
                  const accounts = [t.from_wallet_id && walletName.get(t.from_wallet_id), t.to_wallet_id && walletName.get(t.to_wallet_id)].filter(Boolean).join(" → ");
                  const tags = tagsFor.get(t.id) ?? [];
                  return (
                    <li key={t.id}>
                      <Link href={`/transactions/${t.id}`} className="flex items-start justify-between gap-3 px-4 py-3 hover:bg-surface-2">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium">{t.description}</p>
                          <p className="truncate text-xs text-muted">
                            {t.category_id ? catName.get(t.category_id) : kindLabel.get(t.kind)} · {accounts}
                            {t.recurring_rule_id ? " · Repeats" : ""}{t.status === "pending" ? " · Pending" : ""}{t.import_batch_id ? " · Imported" : ""}
                          </p>
                          {tags.length > 0 && <p className="mt-1 flex flex-wrap gap-1">{tags.map((n) => <span key={n} className="rounded bg-surface-2 px-1.5 py-0.5 text-[11px] text-muted">{n}</span>)}</p>}
                        </div>
                        <div className="shrink-0 text-right">
                          <p className={cx("tabular text-sm font-semibold", dir === "in" && "text-success", dir === "out" && "text-text")}>
                            {dir === "in" ? "+" : dir === "out" ? "−" : ""}{amount}
                          </p>
                          {t.original_currency !== t.base_currency && b && <p className="tabular text-xs text-muted">{formatMinor(t.base_amount_minor, b)}</p>}
                          {dir === "move" && <p className="text-xs text-muted">{kindLabel.get(t.kind)}</p>}
                        </div>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}

      {pages > 1 && (
        <nav aria-label="Pages" className="mt-6 flex items-center justify-between text-sm">
          {page > 1 ? <Link className="font-medium text-accent hover:underline" href={linkWith({ page: String(page - 1) })}>← Newer</Link> : <span />}
          <span className="text-muted">Page {page} of {pages}</span>
          {page < pages ? <Link className="font-medium text-accent hover:underline" href={linkWith({ page: String(page + 1) })}>Older →</Link> : <span />}
        </nav>
      )}
    </>
  );
}
