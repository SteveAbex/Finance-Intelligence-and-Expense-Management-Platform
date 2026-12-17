/**
 * Neutralises spreadsheet formula injection: text that starts with =, +, -, @, tab or carriage
 * return is prefixed with an apostrophe so Excel, Sheets and LibreOffice treat it as text.
 */
export function sanitizeCell(value: string): string {
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}

export function csvField(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "";
  const s = typeof value === "number" ? String(value) : sanitizeCell(value);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(header: string[], rows: (string | number | null)[][]): string {
  return [header, ...rows].map((r) => r.map(csvField).join(",")).join("\r\n") + "\r\n";
}

/** Minor units to a plain decimal string for exports (no grouping, "." separator). */
export function minorToDecimal(minor: number | bigint, minorUnits: number): string {
  const v = BigInt(minor);
  const neg = v < 0n;
  const abs = neg ? -v : v;
  if (minorUnits === 0) return (neg ? "-" : "") + abs.toString();
  const s = abs.toString().padStart(minorUnits + 1, "0");
  return `${neg ? "-" : ""}${s.slice(0, -minorUnits)}.${s.slice(-minorUnits)}`;
}
