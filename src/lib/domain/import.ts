import { z } from "zod";
import { isRealDate } from "@/lib/validation";

export const MAX_IMPORT_ROWS = 2000;

export const DATE_FORMATS = [
  { value: "DMY", label: "Day/Month/Year (17/12/2026)" },
  { value: "MDY", label: "Month/Day/Year (12/17/2026)" },
  { value: "YMD", label: "Year-Month-Day (2026-12-17)" },
] as const;

const col = z.number().int().min(0).max(200);

export const importRequestSchema = z.object({
  fileName: z.string().trim().min(1).max(200),
  walletId: z.string().uuid(),
  dateFormat: z.enum(["DMY", "MDY", "YMD"]),
  amountMode: z.enum(["signed", "split"]),
  columns: z.object({
    date: col,
    description: col,
    amount: col.nullable(),
    debit: col.nullable(),
    credit: col.nullable(),
    category: col.nullable(),
    notes: col.nullable(),
  }),
  defaultExpenseCategoryId: z.string().uuid(),
  defaultIncomeCategoryId: z.string().uuid(),
  rows: z.array(z.array(z.string().max(500)).max(200)).min(1).max(MAX_IMPORT_ROWS),
});

export type ImportRequest = z.infer<typeof importRequestSchema>;

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

function pad(n: number) {
  return String(n).padStart(2, "0");
}

/** Parses a bank-statement date into YYYY-MM-DD, or null. ISO dates are accepted whatever the chosen format. */
export function parseStatementDate(raw: string, format: "DMY" | "MDY" | "YMD"): string | null {
  const s = raw.trim();
  if (!s) return null;
  let y: number, m: number, d: number;
  let match = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ].*)?$/.exec(s);
  if (match) {
    [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  } else if ((match = /^(\d{1,2})[\s\-/.]([A-Za-z]{3,9})[\s\-/.,]+(\d{2,4})$/.exec(s))) {
    const mi = MONTHS.indexOf(match[2].slice(0, 3).toLowerCase());
    if (mi < 0) return null;
    [d, m, y] = [Number(match[1]), mi + 1, Number(match[3])];
  } else if ((match = /^([A-Za-z]{3,9})[\s\-/.]+(\d{1,2}),?[\s\-/.]+(\d{2,4})$/.exec(s))) {
    const mi = MONTHS.indexOf(match[1].slice(0, 3).toLowerCase());
    if (mi < 0) return null;
    [m, d, y] = [mi + 1, Number(match[2]), Number(match[3])];
  } else if ((match = /^(\d{1,4})[\-/.](\d{1,2})[\-/.](\d{1,4})$/.exec(s))) {
    const [a, b, c] = [Number(match[1]), Number(match[2]), Number(match[3])];
    if (format === "YMD" || match[1].length === 4) [y, m, d] = [a, b, c];
    else if (format === "MDY") [m, d, y] = [a, b, c];
    else [d, m, y] = [a, b, c];
  } else {
    return null;
  }
  if (y < 100) y += 2000;
  const iso = `${y}-${pad(m)}-${pad(d)}`;
  return isRealDate(iso) ? iso : null;
}

/**
 * Normalises a statement amount to a plain signed decimal string ("-1500.50").
 * Handles currency symbols and codes, thousands separators, (brackets) and DR/CR suffixes.
 */
export function parseStatementAmount(raw: string): string | null {
  let s = raw.trim();
  if (!s) return null;
  let negative = false;
  if (/^\(.*\)$/.test(s)) {
    negative = true;
    s = s.slice(1, -1);
  }
  const suffix = /\s*(DR|CR)\.?$/i.exec(s);
  if (suffix) {
    if (suffix[1].toUpperCase() === "DR") negative = true;
    s = s.slice(0, suffix.index);
  }
  s = s.replace(/[A-Za-z₦$€£¥₵]/g, "").replace(/[,\s]/g, "");
  if (s.startsWith("-")) {
    negative = !negative;
    s = s.slice(1);
  } else if (s.startsWith("+")) {
    s = s.slice(1);
  }
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  if (/^0+(\.0+)?$/.test(s)) return "0";
  return (negative ? "-" : "") + s;
}

export type MappedRow =
  | { line: number; ok: true; kind: "income" | "expense"; occurredOn: string; description: string; amount: string; categoryName: string; notes: string }
  | { line: number; ok: false; error: string };

/** Applies the column mapping to one data row. Line numbers count the header as line 1. */
export function mapImportRow(cells: string[], index: number, req: Pick<ImportRequest, "dateFormat" | "amountMode" | "columns">): MappedRow {
  const line = index + 2;
  const at = (i: number | null) => (i === null ? "" : (cells[i] ?? "").trim());
  const occurredOn = parseStatementDate(at(req.columns.date), req.dateFormat);
  if (!occurredOn) return { line, ok: false, error: `Date "${at(req.columns.date)}" could not be read` };
  const description = at(req.columns.description).replace(/\s+/g, " ").slice(0, 280);
  if (!description) return { line, ok: false, error: "Description is empty" };

  let signed: string | null;
  if (req.amountMode === "signed") {
    signed = parseStatementAmount(at(req.columns.amount));
  } else {
    const debit = parseStatementAmount(at(req.columns.debit));
    const credit = parseStatementAmount(at(req.columns.credit));
    const hasDebit = debit !== null && debit !== "0";
    const hasCredit = credit !== null && credit !== "0";
    if (hasDebit && hasCredit) return { line, ok: false, error: "Row has both a debit and a credit" };
    signed = hasDebit ? "-" + debit!.replace(/^-/, "") : hasCredit ? credit!.replace(/^-/, "") : null;
  }
  if (signed === null || signed === "0") return { line, ok: false, error: "Amount is missing or zero" };
  const kind = signed.startsWith("-") ? "expense" : "income";
  return {
    line,
    ok: true,
    kind,
    occurredOn,
    description,
    amount: signed.replace(/^-/, ""),
    categoryName: at(req.columns.category),
    notes: at(req.columns.notes).slice(0, 2000),
  };
}

/** Guesses columns from common bank-statement headers. */
export function guessColumns(headers: string[]) {
  const find = (...patterns: RegExp[]) => {
    const i = headers.findIndex((h) => patterns.some((p) => p.test(h.trim())));
    return i >= 0 ? i : null;
  };
  const debit = find(/^(debit|withdrawal|money out|dr)s?\b/i, /debit/i);
  const credit = find(/^(credit|deposit|lodgement|money in|cr)s?\b/i, /credit/i);
  return {
    date: find(/^(transaction |trans\.? |value |posting |txn )?date$/i, /date/i),
    description: find(/^(description|narration|narrative|details|remarks?|memo|particulars|payee)$/i, /desc|narrat|detail|remark/i),
    amount: find(/^amount$/i, /amount/i),
    debit,
    credit,
    category: find(/^category$/i, /categor/i),
    notes: find(/^(notes?|comments?|reference|ref)$/i),
    amountMode: debit !== null && credit !== null ? ("split" as const) : ("signed" as const),
  };
}
