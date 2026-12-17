"use client";

import Link from "next/link";
import { useActionState, useMemo, useState } from "react";
import { Alert, Button, Card, Field, Select } from "@/components/ui";
import { SubmitButton } from "@/components/ui/submit-button";
import { DATE_FORMATS, MAX_IMPORT_ROWS, guessColumns, mapImportRow } from "@/lib/domain/import";
import { importTransactionsAction, undoImportAction, type ImportState } from "./actions";

type Wallet = { id: string; name: string; currency: string; type: string };
type Category = { id: string; name: string; applies_to: string };
type Table = { fileName: string; headers: string[]; rows: string[][] };

const MAX_FILE_BYTES = 5 * 1024 * 1024;

function cellToString(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === "object") {
    const o = v as { text?: unknown; result?: unknown; richText?: { text: string }[] };
    if (Array.isArray(o.richText)) return o.richText.map((r) => r.text).join("");
    if (o.result !== undefined) return cellToString(o.result);
    if (o.text !== undefined) return String(o.text);
    return "";
  }
  return String(v);
}

/** Drops leading empty or title rows: the header is the first row with at least two filled cells. */
function toTable(fileName: string, all: string[][]): Table | string {
  const nonEmpty = all.map((r) => r.map((c) => c.trim())).filter((r) => r.some((c) => c !== ""));
  const headerIndex = nonEmpty.findIndex((r) => r.filter(Boolean).length >= 2);
  if (headerIndex < 0) return "This file has no rows we can read.";
  const headers = nonEmpty[headerIndex].map((h, i) => h || `Column ${i + 1}`);
  const rows = nonEmpty.slice(headerIndex + 1);
  if (rows.length === 0) return "This file has a header row but no transactions.";
  if (rows.length > MAX_IMPORT_ROWS) return `This file has ${rows.length.toLocaleString()} rows. Import up to ${MAX_IMPORT_ROWS.toLocaleString()} at a time.`;
  return { fileName, headers: headers.slice(0, 200), rows: rows.map((r) => r.slice(0, 200).map((c) => c.slice(0, 500))) };
}

async function readFile(file: File): Promise<Table | string> {
  if (file.size > MAX_FILE_BYTES) return "Files can be up to 5 MB.";
  const name = file.name.toLowerCase();
  if (name.endsWith(".csv") || name.endsWith(".txt") || file.type === "text/csv") {
    const Papa = (await import("papaparse")).default;
    const text = await file.text();
    const res = Papa.parse<string[]>(text, { skipEmptyLines: "greedy" });
    return toTable(file.name, res.data.map((r) => r.map((c) => String(c ?? ""))));
  }
  if (name.endsWith(".xlsx")) {
    const ExcelJS = (await import("exceljs")).default;
    const wb = new ExcelJS.Workbook();
    try {
      await wb.xlsx.load(await file.arrayBuffer());
    } catch {
      return "This Excel file could not be opened. Save it again as .xlsx or CSV and retry.";
    }
    const ws = wb.worksheets[0];
    if (!ws) return "This workbook has no sheets.";
    const out: string[][] = [];
    ws.eachRow({ includeEmpty: false }, (row) => {
      const vals = Array.isArray(row.values) ? row.values.slice(1) : [];
      out.push(vals.map(cellToString));
    });
    return toTable(file.name, out);
  }
  return "Choose a CSV or Excel (.xlsx) file. Older .xls files need to be saved as .xlsx first.";
}

export function Importer({ wallets, categories }: { wallets: Wallet[]; categories: Category[] }) {
  const [table, setTable] = useState<Table | null>(null);
  const [fileError, setFileError] = useState("");
  const [loading, setLoading] = useState(false);
  const [state, action] = useActionState<ImportState, FormData>(importTransactionsAction, {});

  const expenseCats = categories.filter((c) => c.applies_to === "expense");
  const incomeCats = categories.filter((c) => c.applies_to === "income");
  const pick = (list: Category[], ...names: string[]) => list.find((c) => names.includes(c.name.toLowerCase()))?.id ?? list[0]?.id ?? "";

  const [walletId, setWalletId] = useState(wallets.find((w) => w.type === "bank")?.id ?? wallets[0]?.id ?? "");
  const [dateFormat, setDateFormat] = useState<"DMY" | "MDY" | "YMD">("DMY");
  const [amountMode, setAmountMode] = useState<"signed" | "split">("signed");
  const [cols, setCols] = useState<Record<string, number | null>>({});
  const [defExpense, setDefExpense] = useState(pick(expenseCats, "miscellaneous", "other", "uncategorised"));
  const [defIncome, setDefIncome] = useState(pick(incomeCats, "other income", "other"));

  const onFile = async (file: File | undefined) => {
    setFileError("");
    setTable(null);
    if (!file) return;
    setLoading(true);
    try {
      const t = await readFile(file);
      if (typeof t === "string") setFileError(t);
      else {
        const g = guessColumns(t.headers);
        setCols({ date: g.date, description: g.description, amount: g.amount, debit: g.debit, credit: g.credit, category: g.category, notes: g.notes });
        setAmountMode(g.amountMode);
        setTable(t);
      }
    } catch {
      setFileError("We could not read this file.");
    } finally {
      setLoading(false);
    }
  };

  const columns = {
    date: cols.date ?? null, description: cols.description ?? null, amount: cols.amount ?? null,
    debit: cols.debit ?? null, credit: cols.credit ?? null, category: cols.category ?? null, notes: cols.notes ?? null,
  };
  const ready = table && columns.date !== null && columns.description !== null &&
    (amountMode === "signed" ? columns.amount !== null : columns.debit !== null && columns.credit !== null);

  const preview = useMemo(() => {
    if (!table || !ready) return [];
    const req = { dateFormat, amountMode, columns: columns as { date: number; description: number; amount: number | null; debit: number | null; credit: number | null; category: number | null; notes: number | null } };
    return table.rows.map((r, i) => mapImportRow(r, i, req));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [table, ready, dateFormat, amountMode, JSON.stringify(columns)]);
  const okCount = preview.filter((p) => p.ok).length;

  if (state.result) {
    const r = state.result;
    return (
      <Card>
        <h2 className="mb-2 text-lg font-semibold">Import finished</h2>
        <ul className="mb-4 text-sm">
          <li>{r.imported.toLocaleString()} transaction{r.imported === 1 ? "" : "s"} imported</li>
          <li>{r.duplicates.toLocaleString()} already recorded, skipped</li>
          <li>{r.skipped.length.toLocaleString()} row{r.skipped.length === 1 ? "" : "s"} could not be read</li>
        </ul>
        {r.skipped.length > 0 && (
          <details className="mb-4 text-sm">
            <summary className="cursor-pointer font-medium">Rows that were not imported</summary>
            <ul className="mt-2 list-disc pl-5 text-muted">
              {r.skipped.map((s) => <li key={s.line}>Line {s.line}: {s.error}</li>)}
            </ul>
          </details>
        )}
        <div className="flex flex-wrap gap-2">
          <Link href="/transactions" className="inline-flex min-h-11 items-center rounded-lg bg-accent px-4 text-sm font-semibold text-white hover:bg-accent-strong dark:text-black">View transactions</Link>
          {r.imported > 0 && (
            <form action={undoImportAction}>
              <input type="hidden" name="batchId" value={r.batchId} />
              <SubmitButton variant="secondary" pendingText="Undoing…">Undo this import</SubmitButton>
            </form>
          )}
        </div>
      </Card>
    );
  }

  const colSelect = (key: keyof typeof columns, label: string, optional = false) => (
    <Field label={label} htmlFor={`c-${key}`}>
      <Select id={`c-${key}`} value={columns[key] ?? ""} onChange={(e) => setCols({ ...cols, [key]: e.target.value === "" ? null : Number(e.target.value) })}>
        <option value="">{optional ? "Not in this file" : "Choose a column"}</option>
        {table!.headers.map((h, i) => <option key={i} value={i}>{h}</option>)}
      </Select>
    </Field>
  );

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <h2 className="mb-3 font-semibold">1. Choose a file</h2>
        <label htmlFor="imp-file" className="mb-1.5 block text-sm font-medium">Bank statement or spreadsheet</label>
        <input id="imp-file" type="file" accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          onChange={(e) => onFile(e.target.files?.[0])}
          className="text-sm file:mr-3 file:min-h-11 file:rounded-lg file:border file:border-border file:bg-surface file:px-4 file:text-sm file:font-semibold" />
        <p className="mt-2 text-xs text-muted">CSV or Excel (.xlsx), up to {MAX_IMPORT_ROWS.toLocaleString()} rows. The file is read in your browser; only the rows you import are sent.</p>
        {loading && <p className="mt-3 text-sm text-muted" role="status">Reading file…</p>}
        {fileError && <div className="mt-3"><Alert tone="error">{fileError}</Alert></div>}
      </Card>

      {table && (
        <Card>
          <h2 className="mb-1 font-semibold">2. Match the columns</h2>
          <p className="mb-4 text-sm text-muted">{table.fileName}: {table.rows.length.toLocaleString()} rows found.</p>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Import into account" htmlFor="c-wallet">
              <Select id="c-wallet" value={walletId} onChange={(e) => setWalletId(e.target.value)}>
                {wallets.map((w) => <option key={w.id} value={w.id}>{w.name} ({w.currency})</option>)}
              </Select>
            </Field>
            {colSelect("date", "Date column")}
            <Field label="Date format" htmlFor="c-df">
              <Select id="c-df" value={dateFormat} onChange={(e) => setDateFormat(e.target.value as "DMY" | "MDY" | "YMD")}>
                {DATE_FORMATS.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
              </Select>
            </Field>
            {colSelect("description", "Description column")}
            <Field label="Amounts are" htmlFor="c-mode">
              <Select id="c-mode" value={amountMode} onChange={(e) => setAmountMode(e.target.value as "signed" | "split")}>
                <option value="signed">One column (negative = money out)</option>
                <option value="split">Separate debit and credit columns</option>
              </Select>
            </Field>
            {amountMode === "signed" ? colSelect("amount", "Amount column") : (
              <>
                {colSelect("debit", "Debit (money out) column")}
                {colSelect("credit", "Credit (money in) column")}
              </>
            )}
            {colSelect("category", "Category column", true)}
            {colSelect("notes", "Notes or reference column", true)}
            <Field label="Category for money out" htmlFor="c-defexp" hint="Used when the file has no matching category">
              <Select id="c-defexp" value={defExpense} onChange={(e) => setDefExpense(e.target.value)}>
                {expenseCats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select>
            </Field>
            <Field label="Category for money in" htmlFor="c-definc">
              <Select id="c-definc" value={defIncome} onChange={(e) => setDefIncome(e.target.value)}>
                {incomeCats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select>
            </Field>
          </div>
        </Card>
      )}

      {table && ready && (
        <Card>
          <h2 className="mb-1 font-semibold">3. Check and import</h2>
          <p className="mb-3 text-sm text-muted" aria-live="polite">
            {okCount.toLocaleString()} of {preview.length.toLocaleString()} rows can be imported.
            {preview.length - okCount > 0 ? " Rows with problems are skipped." : ""} Transfers between your own accounts can be changed to transfers after importing.
          </p>
          <div className="mb-4 overflow-x-auto">
            <table className="w-full min-w-[32rem] text-left text-sm">
              <thead className="text-xs uppercase text-muted">
                <tr><th className="py-2 pr-3">Line</th><th className="py-2 pr-3">Date</th><th className="py-2 pr-3">Description</th><th className="py-2 pr-3">Type</th><th className="py-2 text-right">Amount</th></tr>
              </thead>
              <tbody className="divide-y divide-border">
                {preview.slice(0, 8).map((p) => p.ok ? (
                  <tr key={p.line}><td className="py-2 pr-3 text-muted">{p.line}</td><td className="py-2 pr-3">{p.occurredOn}</td><td className="max-w-[16rem] truncate py-2 pr-3">{p.description}</td><td className="py-2 pr-3">{p.kind === "expense" ? "Money out" : "Money in"}</td><td className="tabular py-2 text-right">{p.amount}</td></tr>
                ) : (
                  <tr key={p.line} className="text-danger"><td className="py-2 pr-3">{p.line}</td><td colSpan={4} className="py-2">{p.error}</td></tr>
                ))}
              </tbody>
            </table>
            {preview.length > 8 && <p className="mt-2 text-xs text-muted">Showing the first 8 rows.</p>}
          </div>
          {state.error && <div className="mb-3"><Alert tone="error">{state.error}</Alert></div>}
          <form action={action} className="flex flex-wrap gap-2">
            <input type="hidden" name="payload" value={JSON.stringify({
              fileName: table.fileName.slice(0, 200), walletId, dateFormat, amountMode, columns,
              defaultExpenseCategoryId: defExpense, defaultIncomeCategoryId: defIncome, rows: table.rows,
            })} />
            <SubmitButton disabled={okCount === 0} pendingText="Importing…">Import {okCount.toLocaleString()} transaction{okCount === 1 ? "" : "s"}</SubmitButton>
            <Button type="button" variant="ghost" onClick={() => setTable(null)}>Start again</Button>
          </form>
        </Card>
      )}
    </div>
  );
}
