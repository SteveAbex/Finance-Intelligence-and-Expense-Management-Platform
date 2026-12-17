import { describe, expect, it } from "vitest";
import { guessColumns, mapImportRow, parseStatementAmount, parseStatementDate } from "./import";
import { csvField, minorToDecimal, sanitizeCell, toCsv } from "./export";

describe("parseStatementDate", () => {
  it("reads common Nigerian bank formats", () => {
    expect(parseStatementDate("17/12/2026", "DMY")).toBe("2026-12-17");
    expect(parseStatementDate("17-Dec-2026", "DMY")).toBe("2026-12-17");
    expect(parseStatementDate("17 December 2026", "MDY")).toBe("2026-12-17");
    expect(parseStatementDate("Dec 17, 2026", "DMY")).toBe("2026-12-17");
    expect(parseStatementDate("2026-12-17T09:30:00", "DMY")).toBe("2026-12-17");
    expect(parseStatementDate("12/17/26", "MDY")).toBe("2026-12-17");
    expect(parseStatementDate("2026.12.17", "DMY")).toBe("2026-12-17");
  });
  it("rejects impossible dates", () => {
    expect(parseStatementDate("31/02/2026", "DMY")).toBeNull();
    expect(parseStatementDate("17/12/2026", "MDY")).toBeNull();
    expect(parseStatementDate("yesterday", "DMY")).toBeNull();
  });
});

describe("parseStatementAmount", () => {
  it("normalises symbols, separators, brackets and DR/CR", () => {
    expect(parseStatementAmount("₦1,500.50")).toBe("1500.50");
    expect(parseStatementAmount("NGN 650,000.00")).toBe("650000.00");
    expect(parseStatementAmount("(2,000.00)")).toBe("-2000.00");
    expect(parseStatementAmount("3,000.00 DR")).toBe("-3000.00");
    expect(parseStatementAmount("3,000.00 CR")).toBe("3000.00");
    expect(parseStatementAmount("-45")).toBe("-45");
    expect(parseStatementAmount("0.00")).toBe("0");
    expect(parseStatementAmount("abc")).toBeNull();
    expect(parseStatementAmount("")).toBeNull();
  });
});

describe("mapImportRow", () => {
  const signed = { dateFormat: "DMY" as const, amountMode: "signed" as const, columns: { date: 0, description: 1, amount: 2, debit: null, credit: null, category: 3, notes: null } };
  it("maps negative amounts to expenses and positive to income", () => {
    expect(mapImportRow(["01/12/2026", "Shoprite Lekki", "-25,000.00", "Groceries"], 0, signed)).toMatchObject({ ok: true, kind: "expense", amount: "25000.00", categoryName: "Groceries", line: 2 });
    expect(mapImportRow(["25/12/2026", "Salary", "650,000.00", ""], 1, signed)).toMatchObject({ ok: true, kind: "income", amount: "650000.00", line: 3 });
  });
  it("handles debit/credit columns", () => {
    const split = { ...signed, amountMode: "split" as const, columns: { ...signed.columns, amount: null, debit: 2, credit: 3, category: null } };
    expect(mapImportRow(["01/12/2026", "POS Purchase", "5,000.00", ""], 0, split)).toMatchObject({ ok: true, kind: "expense", amount: "5000.00" });
    expect(mapImportRow(["01/12/2026", "Transfer in", "", "20,000"], 0, split)).toMatchObject({ ok: true, kind: "income", amount: "20000" });
    expect(mapImportRow(["01/12/2026", "Odd", "1", "2"], 0, split)).toMatchObject({ ok: false });
  });
  it("reports unreadable rows with their line number", () => {
    expect(mapImportRow(["soon", "X", "1"], 4, signed)).toEqual({ line: 6, ok: false, error: 'Date "soon" could not be read' });
    expect(mapImportRow(["01/12/2026", "", "1"], 0, signed)).toMatchObject({ ok: false, error: "Description is empty" });
    expect(mapImportRow(["01/12/2026", "X", "0.00"], 0, signed)).toMatchObject({ ok: false });
  });
});

describe("guessColumns", () => {
  it("recognises typical statement headers", () => {
    expect(guessColumns(["Trans. Date", "Value Date", "Narration", "Debit", "Credit", "Balance"])).toMatchObject({ date: 0, description: 2, debit: 3, credit: 4, amountMode: "split" });
    expect(guessColumns(["Date", "Description", "Amount", "Category"])).toMatchObject({ date: 0, description: 1, amount: 2, category: 3, amountMode: "signed" });
  });
});

describe("export helpers", () => {
  it("neutralises formula injection", () => {
    expect(sanitizeCell("=HYPERLINK(\"http://x\")")).toBe("'=HYPERLINK(\"http://x\")");
    expect(sanitizeCell("+234 800")).toBe("'+234 800");
    expect(sanitizeCell("@SUM(A1)")).toBe("'@SUM(A1)");
    expect(sanitizeCell("Shoprite")).toBe("Shoprite");
    expect(csvField(-1500)).toBe("-1500");
    expect(csvField('Say "hi", ok')).toBe('"Say ""hi"", ok"');
  });
  it("builds CSV with CRLF and decimal amounts", () => {
    expect(toCsv(["a", "b"], [["x", 1]])).toBe("a,b\r\nx,1\r\n");
    expect(minorToDecimal(150050, 2)).toBe("1500.50");
    expect(minorToDecimal(-5, 2)).toBe("-0.05");
    expect(minorToDecimal(1234, 0)).toBe("1234");
  });
});
