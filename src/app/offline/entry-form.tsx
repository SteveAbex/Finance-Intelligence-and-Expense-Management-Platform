"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, Button, Card, Field, Input, Select } from "@/components/ui";
import { OFFLINE_KINDS, type OfflineEntry, type OfflineKind, type OfflineReference } from "@/lib/offline/entry";
import { enqueue, listQueue, loadReference, offlineSupported, removeFromQueue } from "@/lib/offline/store";

const AMOUNT = /^(\d{1,3}(,\d{3})+|\d+)(\.\d{1,3})?$/;

function localToday() {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

type Errors = Partial<Record<"description" | "amount" | "walletId" | "toWalletId" | "toAmount" | "occurredOn" | "categoryId", string>>;

export function OfflineEntryForm() {
  const [ready, setReady] = useState(false);
  const [supported, setSupported] = useState(true);
  const [online, setOnline] = useState(true);
  const [ref, setRef] = useState<OfflineReference | null>(null);
  const [queue, setQueue] = useState<OfflineEntry[]>([]);
  const [kind, setKind] = useState<OfflineKind>("expense");
  const [walletId, setWalletId] = useState("");
  const [toWalletId, setToWalletId] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [notice, setNotice] = useState("");
  const [formKey, setFormKey] = useState(0);

  const reload = useCallback(async () => {
    const r = await loadReference();
    setRef(r);
    setQueue(r ? await listQueue(r.ownerId) : []);
  }, []);

  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    const t = setTimeout(() => {
      update();
      if (!offlineSupported()) {
        setSupported(false);
        setReady(true);
        return;
      }
      reload().catch(() => setSupported(false)).finally(() => setReady(true));
    }, 0);
    return () => {
      clearTimeout(t);
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, [reload]);

  const wallets = useMemo(() => ref?.wallets ?? [], [ref]);
  const from = wallets.find((w) => w.id === (walletId || wallets[0]?.id));
  const to = wallets.find((w) => w.id === toWalletId);
  const categories = (ref?.categories ?? []).filter((c) => c.appliesTo === (kind === "income" ? "income" : "expense"));

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!ref || !from) return;
    const f = new FormData(e.currentTarget);
    const get = (k: string) => String(f.get(k) ?? "").trim();
    const next: Errors = {};
    const description = get("description");
    const amount = get("amount");
    const occurredOn = get("occurredOn");
    const toAmount = get("toAmount");
    if (!description) next.description = "Add a short description";
    if (!AMOUNT.test(amount) || Number(amount.replace(/,/g, "")) <= 0) next.amount = "Enter an amount, e.g. 4,500 or 4500.50";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(occurredOn)) next.occurredOn = "Choose a date";
    if (kind !== "transfer" && !get("categoryId")) next.categoryId = "Choose a category";
    if (kind === "transfer") {
      if (!to) next.toWalletId = "Choose the account the money went to";
      else if (to.id === from.id) next.toWalletId = "Choose two different accounts";
      else if (to.currency !== from.currency && (!AMOUNT.test(toAmount) || Number(toAmount.replace(/,/g, "")) <= 0))
        next.toAmount = `Enter the amount received in ${to.currency}`;
    }
    setErrors(next);
    if (Object.keys(next).length) return;
    await enqueue({
      id: crypto.randomUUID(),
      ownerId: ref.ownerId,
      createdAt: new Date().toISOString(),
      kind,
      occurredOn,
      description,
      amount,
      walletId: from.id,
      toWalletId: kind === "transfer" ? (to?.id ?? "") : "",
      toAmount: kind === "transfer" && to && to.currency !== from.currency ? toAmount : "",
      categoryId: kind === "transfer" ? "" : get("categoryId"),
      notes: get("notes"),
    });
    setNotice(`Saved on this device: ${description}. It will be added to your records when you are back online.`);
    setFormKey((k) => k + 1);
    await reload();
  }

  async function remove(id: string) {
    await removeFromQueue(id);
    await reload();
  }

  if (!ready) return <p className="text-sm text-muted">Loading…</p>;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{online ? "Offline entry" : "You are offline"}</h1>
        <p className="mt-1 text-sm text-muted">
          {online
            ? "You are back online. Open the app to send anything saved on this device."
            : "Record a transaction now. It is kept encrypted on this device and saved to your account when you reconnect."}
        </p>
        {online && (
          <a href="/home" className="mt-3 inline-flex min-h-11 items-center rounded-lg bg-accent px-4 text-sm font-semibold text-white dark:text-black">
            Open the app
          </a>
        )}
      </div>

      {!supported && <Alert tone="error">This browser cannot store entries securely, so offline entry is not available here.</Alert>}
      {supported && !ref && (
        <Alert>Offline entry becomes available on this device after you sign in once while online.</Alert>
      )}
      {notice && <Alert tone="success">{notice}</Alert>}

      {ref && wallets.length === 0 && <Alert>Add an account while online first; offline entries need an account.</Alert>}

      {ref && wallets.length > 0 && (
        <Card>
          <form key={formKey} onSubmit={onSubmit} noValidate className="flex flex-col gap-4" aria-label="Offline transaction">
            <Field label="Type" htmlFor="off-kind">
              <Select id="off-kind" name="kind" value={kind} onChange={(e) => setKind(e.target.value as OfflineKind)}>
                {OFFLINE_KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
              </Select>
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Date" htmlFor="off-date" error={errors.occurredOn}>
                <Input id="off-date" name="occurredOn" type="date" defaultValue={localToday()} required />
              </Field>
              <Field label={kind === "income" ? "Paid into" : "From account"} htmlFor="off-wallet" error={errors.walletId}>
                <Select id="off-wallet" name="walletId" value={from?.id} onChange={(e) => setWalletId(e.target.value)}>
                  {wallets.map((w) => <option key={w.id} value={w.id}>{w.name} ({w.currency})</option>)}
                </Select>
              </Field>
            </div>
            <Field label="Description" htmlFor="off-desc" error={errors.description}>
              <Input id="off-desc" name="description" maxLength={280} autoComplete="off" aria-invalid={!!errors.description} required />
            </Field>
            <Field label={`Amount (${from?.currency ?? ""})`} htmlFor="off-amount" error={errors.amount}>
              <Input id="off-amount" name="amount" inputMode="decimal" autoComplete="off" aria-invalid={!!errors.amount} required />
            </Field>
            {kind === "transfer" ? (
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="To account" htmlFor="off-to" error={errors.toWalletId}>
                  <Select id="off-to" name="toWalletId" value={toWalletId} onChange={(e) => setToWalletId(e.target.value)} aria-invalid={!!errors.toWalletId}>
                    <option value="">Choose…</option>
                    {wallets.filter((w) => w.id !== from?.id).map((w) => <option key={w.id} value={w.id}>{w.name} ({w.currency})</option>)}
                  </Select>
                </Field>
                {to && from && to.currency !== from.currency && (
                  <Field label={`Amount received (${to.currency})`} htmlFor="off-to-amount" error={errors.toAmount}>
                    <Input id="off-to-amount" name="toAmount" inputMode="decimal" autoComplete="off" aria-invalid={!!errors.toAmount} />
                  </Field>
                )}
              </div>
            ) : (
              <Field label="Category" htmlFor="off-cat" error={errors.categoryId}>
                <Select id="off-cat" name="categoryId" defaultValue="" aria-invalid={!!errors.categoryId}>
                  <option value="">Choose…</option>
                  {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </Select>
              </Field>
            )}
            <Field label="Notes" htmlFor="off-notes" hint="Optional">
              <Input id="off-notes" name="notes" maxLength={2000} autoComplete="off" />
            </Field>
            <Button type="submit">Save on this device</Button>
          </form>
        </Card>
      )}

      {queue.length > 0 && (
        <Card>
          <h2 className="mb-3 font-semibold">Waiting to be sent ({queue.length})</h2>
          <ul className="divide-y divide-border">
            {queue.map((q) => {
              const w = wallets.find((x) => x.id === q.walletId);
              return (
                <li key={q.id} className="flex flex-wrap items-start justify-between gap-3 py-3 text-sm">
                  <div className="min-w-0">
                    <p className="font-medium">{q.description}</p>
                    <p className="text-muted">
                      {q.occurredOn} · {OFFLINE_KINDS.find((k) => k.value === q.kind)?.label} · {w?.currency ?? ""} {q.amount}
                    </p>
                    {q.error && <p className="mt-1 text-danger">Not saved: {q.error}</p>}
                  </div>
                  <Button type="button" variant="secondary" onClick={() => remove(q.id)} aria-label={`Remove ${q.description}`}>Remove</Button>
                </li>
              );
            })}
          </ul>
        </Card>
      )}
      <p className="text-xs text-muted">
        Entries stay on this device until they are sent. Signing out deletes them, along with the encrypted account list.
      </p>
    </div>
  );
}
