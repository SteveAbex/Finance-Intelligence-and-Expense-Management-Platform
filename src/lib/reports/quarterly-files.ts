import "server-only";
import ExcelJS from "exceljs";
import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from "pdf-lib";
import { sanitizeCell } from "@/lib/domain/export";
import { RATING_LABEL, REPORT_SECTIONS, type Assessment } from "@/lib/domain/quarterly";

export type ReportData = { assessment: Assessment; label: string; previousLabel: string; period: string; generated: string; product: string; fmt: (m: number) => string; currencyCode: string };

const pct = (r: number | null) => (r === null ? "" : Math.round(r * 1000) / 10);

/** Excel workbook: summary, indicators, comparison, months, categories and the written report. */
export async function quarterlyXlsx(d: ReportData): Promise<Buffer> {
  const a = d.assessment;
  const wb = new ExcelJS.Workbook();
  wb.creator = d.product;
  const money = (minor: number) => minor / 100;
  const t = (s: string) => sanitizeCell(s);

  const s1 = wb.addWorksheet("Summary");
  s1.addRows([[t(`${d.product}: quarterly financial health report`)], [t(`${d.label}${a.partial ? " (quarter to date)" : ""}`)], [t(d.period)], [t(`Generated ${d.generated}. Amounts in ${d.currencyCode}. Projections are estimates.`)], []]);
  s1.addRow(["Indicator", "Value", "Rating", "Detail"]).font = { bold: true };
  for (const i of a.indicators) s1.addRow([t(i.label), t(i.value), RATING_LABEL[i.rating], t(i.detail)]);
  s1.columns = [{ width: 26 }, { width: 30 }, { width: 18 }, { width: 90 }];

  const s2 = wb.addWorksheet("Comparison");
  s2.addRow(["Measure", d.label, d.previousLabel]).font = { bold: true };
  const c = a.current;
  const p = a.previousTotals;
  const rows: [string, number, number][] = [
    ["Income", c.income, p.income], ["Expenses", c.expenses, p.expenses], ["Net cash flow", c.netCashFlow, p.netCashFlow],
    ["Savings contributions", c.savingsContributions, p.savingsContributions], ["Investments", c.investments, p.investments],
    ["Debt repaid (principal)", c.debtRepaid, p.debtRepaid], ["Debt interest", c.debtInterest, p.debtInterest],
  ];
  for (const [l, x, y] of rows) s2.addRow([l, money(x), money(y)]);
  s2.addRow(["Savings rate (%)", pct(c.savingsRate), pct(p.savingsRate)]);
  s2.getColumn(2).numFmt = "#,##0.00";
  s2.getColumn(3).numFmt = "#,##0.00";
  s2.columns.forEach((col, i) => (col.width = i === 0 ? 26 : 18));

  const s3 = wb.addWorksheet("Months");
  s3.addRow(["Month", "Income", "Expenses", "Net cash flow", "Savings rate (%)", "Discretionary", "Essential", "Debt payments", "Within budget"]).font = { bold: true };
  for (const m of a.months) s3.addRow([m.label, money(m.income), money(m.expenses), money(m.net), pct(m.savingsRate), money(m.discretionary), money(m.essential), money(m.debtPaid), m.withinBudget === null ? "" : m.withinBudget ? "Yes" : "No"]);
  for (let i = 2; i <= 8; i++) if (i !== 5) s3.getColumn(i).numFmt = "#,##0.00";
  s3.columns.forEach((col) => (col.width = 18));

  const s4 = wb.addWorksheet("Categories");
  s4.addRow(["Category", ...a.months.map((m) => m.label), d.label, d.previousLabel, "Change (%)", "Share of expenses (%)"]).font = { bold: true };
  for (const cat of a.categories) s4.addRow([t(cat.name), ...cat.months.map(money), money(cat.quarter), money(cat.previous), cat.change === null ? "" : pct(cat.change), pct(cat.share)]);
  for (let i = 2; i <= 6; i++) s4.getColumn(i).numFmt = "#,##0.00";
  s4.columns.forEach((col, i) => (col.width = i === 0 ? 28 : 18));

  const s5 = wb.addWorksheet("Report");
  s5.getColumn(1).width = 120;
  for (const [key, title] of REPORT_SECTIONS) {
    s5.addRow([title]).font = { bold: true };
    const v = a.report[key];
    if (Array.isArray(v)) for (const l of v) s5.addRow([t(l)]);
    else for (const [phase, steps] of Object.entries(v)) { s5.addRow([phase]).font = { italic: true }; for (const st of steps as string[]) s5.addRow([t(`• ${st}`)]); }
    s5.addRow([]);
  }
  s5.getColumn(1).alignment = { wrapText: true, vertical: "top" };
  return Buffer.from(await wb.xlsx.writeBuffer());
}

/** Standard PDF fonts only cover Windows-1252, so currency symbols such as ₦ become the currency code. */
export function pdfSafe(s: string, currencyCode: string) {
  return s
    .replace(/₦/g, `${currencyCode} `)
    .replace(/[−–]/g, "-")
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/…/g, "...")
    .replace(/→/g, "->")
    .replace(/[^\x20-\x7E\xA0-\xFF•]/g, "");
}

function wrap(text: string, font: PDFFont, size: number, width: number) {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = "";
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (font.widthOfTextAtSize(next, size) > width && line) {
      lines.push(line);
      line = w;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

export async function quarterlyPdf(d: ReportData): Promise<Uint8Array> {
  const a = d.assessment;
  const doc = await PDFDocument.create();
  doc.setTitle(`Quarterly financial health report ${d.label}`);
  doc.setProducer(d.product);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const W = 595.28, H = 841.89, M = 50, CW = W - 2 * M;
  let page: PDFPage = doc.addPage([W, H]);
  let y = H - M;
  const s = (x: string) => pdfSafe(x, d.currencyCode);
  const need = (h: number) => { if (y - h < M) { page = doc.addPage([W, H]); y = H - M; } };
  const text = (x: string, opts: { size?: number; f?: PDFFont; indent?: number; color?: [number, number, number]; gap?: number } = {}) => {
    const size = opts.size ?? 10;
    const f = opts.f ?? font;
    for (const line of wrap(s(x), f, size, CW - (opts.indent ?? 0))) {
      need(size + 4);
      page.drawText(line, { x: M + (opts.indent ?? 0), y: y - size, size, font: f, color: rgb(...(opts.color ?? [0.07, 0.07, 0.07])) });
      y -= size + 4;
    }
    y -= opts.gap ?? 0;
  };
  const table = (head: string[], rows: string[][], widths: number[]) => {
    const row = (cells: string[], f: PDFFont) => {
      need(14);
      let x = M;
      cells.forEach((c, i) => {
        const v = s(c);
        const tw = f.widthOfTextAtSize(v, 9);
        page.drawText(v, { x: i === 0 ? x : x + widths[i] - tw - 4, y: y - 9, size: 9, font: f });
        x += widths[i];
      });
      y -= 14;
    };
    row(head, bold);
    for (const r of rows) row(r, font);
    y -= 8;
  };

  text(`${d.product}`, { size: 9, color: [0.4, 0.4, 0.4] });
  text("Quarterly financial health report", { size: 18, f: bold, gap: 2 });
  text(`${d.label}${a.partial ? " (quarter to date)" : ""} · ${d.period}`, { size: 10, gap: 2 });
  text(`Generated ${d.generated}. Compared with ${d.previousLabel}. Projections are estimates, not guarantees. Guidance, not financial advice.`, { size: 8, color: [0.4, 0.4, 0.4], gap: 10 });

  text(`Health indicators: ${a.healthy} of ${a.indicators.length} healthy`, { size: 12, f: bold, gap: 4 });
  table(["Indicator", "Value", "Rating"], a.indicators.map((i) => [i.label, i.value, RATING_LABEL[i.rating]]), [190, 200, 105]);
  text("This quarter versus the last", { size: 12, f: bold, gap: 4 });
  table(["Measure", d.label, d.previousLabel, "Change"], a.comparisons.map((c) => [c.label, c.current, c.previous, c.change]), [165, 130, 130, 70]);
  text("Month by month", { size: 12, f: bold, gap: 4 });
  table(["Month", "Income", "Expenses", "Savings rate", "Budget"], a.months.map((m) => [m.label, d.fmt(m.income), d.fmt(m.expenses), m.savingsRate === null ? "-" : `${Math.round(m.savingsRate * 100)}%`, m.withinBudget === null ? "-" : m.withinBudget ? "Within" : "Over"]), [120, 110, 110, 80, 75]);
  if (a.categories.length) {
    text("Top spending categories", { size: 12, f: bold, gap: 4 });
    table(["Category", d.label, d.previousLabel, "Change"], a.categories.map((c) => [c.name, d.fmt(c.quarter), d.fmt(c.previous), c.change === null ? "-" : `${c.change >= 0 ? "+" : "-"}${Math.round(Math.abs(c.change) * 100)}%`]), [185, 120, 120, 70]);
  }
  for (const [key, title] of REPORT_SECTIONS) {
    need(40);
    text(title, { size: 12, f: bold, gap: 2 });
    const v = a.report[key];
    if (Array.isArray(v)) for (const l of v) text(`• ${l}`, { indent: 8, gap: 1 });
    else for (const [phase, steps] of Object.entries(v)) { text(phase, { f: bold, indent: 8 }); for (const st of steps as string[]) text(`• ${st}`, { indent: 16, gap: 1 }); }
    y -= 6;
  }
  const pages = doc.getPages();
  pages.forEach((p, i) => p.drawText(`Page ${i + 1} of ${pages.length}`, { x: W - M - 60, y: 25, size: 8, font, color: rgb(0.5, 0.5, 0.5) }));
  return doc.save();
}
