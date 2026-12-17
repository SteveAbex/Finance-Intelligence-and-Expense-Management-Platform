"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState, useTransition } from "react";
import { Input, Select } from "@/components/ui";
import { PERIOD_PRESETS } from "@/lib/domain/dashboard";

export function PeriodPicker({ preset, from, to, wallet, wallets }: { preset: string; from: string; to: string; wallet: string; wallets: { id: string; name: string }[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, start] = useTransition();
  const [custom, setCustom] = useState(preset === "custom");
  const [cFrom, setCFrom] = useState(from);
  const [cTo, setCTo] = useState(to);

  const go = (patch: Record<string, string>) => {
    const p = new URLSearchParams(params.toString());
    p.delete("notice");
    for (const [k, v] of Object.entries(patch)) {
      if (v) p.set(k, v);
      else p.delete(k);
    }
    start(() => router.push(`${pathname}?${p.toString()}`, { scroll: false }));
  };

  return (
    <div className="flex flex-wrap items-end gap-2" aria-busy={pending}>
      <div>
        <label htmlFor="d-period" className="mb-1 block text-xs font-medium text-muted">Period</label>
        <Select id="d-period" value={custom ? "custom" : preset} className="w-40"
          onChange={(e) => {
            const v = e.target.value;
            if (v === "custom") setCustom(true);
            else {
              setCustom(false);
              go({ period: v, from: "", to: "" });
            }
          }}>
          {PERIOD_PRESETS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
        </Select>
      </div>
      {custom && (
        <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); go({ period: "custom", from: cFrom, to: cTo }); }}>
          <div>
            <label htmlFor="d-from" className="mb-1 block text-xs font-medium text-muted">From</label>
            <Input id="d-from" type="date" value={cFrom} onChange={(e) => setCFrom(e.target.value)} className="w-40" required />
          </div>
          <div>
            <label htmlFor="d-to" className="mb-1 block text-xs font-medium text-muted">To</label>
            <Input id="d-to" type="date" value={cTo} onChange={(e) => setCTo(e.target.value)} className="w-40" required />
          </div>
          <button type="submit" className="inline-flex min-h-11 items-center rounded-lg bg-accent px-4 text-sm font-semibold text-white hover:bg-accent-strong dark:text-black">Apply</button>
        </form>
      )}
      <div>
        <label htmlFor="d-wallet" className="mb-1 block text-xs font-medium text-muted">Account</label>
        <Select id="d-wallet" value={wallet} className="w-44" onChange={(e) => go({ wallet: e.target.value })}>
          <option value="">All accounts</option>
          {wallets.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
        </Select>
      </div>
      {pending && <span className="pb-3 text-xs text-muted" role="status">Updating…</span>}
    </div>
  );
}
