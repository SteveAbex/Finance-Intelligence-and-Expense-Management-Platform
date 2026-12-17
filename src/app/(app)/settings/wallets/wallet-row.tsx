"use client";

import { useState } from "react";
import { Button } from "@/components/ui";
import { WalletForm, type WalletFormValues } from "./wallet-form";
import { deleteWalletAction, setWalletArchivedAction } from "./actions";

export function WalletRow({ values, label, balance, archived, currencies }: {
  values: WalletFormValues & { id: string }; label: string; balance: string; archived: boolean; currencies: { code: string }[];
}) {
  const [editing, setEditing] = useState(false);
  return (
    <li className="py-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="font-medium">{values.name} {archived && <span className="ml-1 rounded bg-surface-2 px-1.5 py-0.5 text-xs text-muted">Archived</span>}</p>
          <p className="text-xs text-muted">{label}{values.institution ? ` · ${values.institution}` : ""}</p>
        </div>
        <div className="flex items-center gap-2">
          <span className="tabular text-sm font-semibold">{balance}</span>
          <Button variant="ghost" className="min-h-9 px-2" onClick={() => setEditing((e) => !e)} aria-expanded={editing}>{editing ? "Close" : "Edit"}</Button>
          <form action={setWalletArchivedAction}>
            <input type="hidden" name="id" value={values.id} />
            <input type="hidden" name="archive" value={archived ? "0" : "1"} />
            <Button variant="ghost" className="min-h-9 px-2">{archived ? "Restore" : "Archive"}</Button>
          </form>
          {archived && (
            <form action={deleteWalletAction} onSubmit={(e) => { if (!confirm(`Delete ${values.name} permanently?`)) e.preventDefault(); }}>
              <input type="hidden" name="id" value={values.id} />
              <Button variant="ghost" className="min-h-9 px-2 text-danger">Delete</Button>
            </form>
          )}
        </div>
      </div>
      {editing && (
        <div className="mt-3 rounded-lg border border-border p-4">
          <WalletForm currencies={currencies} initial={values} onDone={() => setEditing(false)} />
        </div>
      )}
    </li>
  );
}
