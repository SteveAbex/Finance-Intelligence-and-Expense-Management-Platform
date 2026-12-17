export const RECURRENCE_OPTIONS = [
  { value: "", label: "Does not repeat" },
  { value: "weekly:1", label: "Every week" },
  { value: "weekly:2", label: "Every 2 weeks" },
  { value: "monthly:1", label: "Every month" },
  { value: "monthly:3", label: "Every 3 months" },
  { value: "yearly:1", label: "Every year" },
] as const;

export type Frequency = "daily" | "weekly" | "monthly" | "yearly";

export function parseRecurrence(value: string): { frequency: Frequency; interval: number } | null {
  const m = /^(daily|weekly|monthly|yearly):(\d{1,2})$/.exec(value);
  if (!m) return null;
  const interval = Number(m[2]);
  if (interval < 1 || interval > 12) return null;
  return { frequency: m[1] as Frequency, interval };
}

function ymd(y: number, m0: number, d: number) {
  return new Date(Date.UTC(y, m0, d)).toISOString().slice(0, 10);
}

/** Adds months to an anchor date, clamping to the last day of the target month (Postgres semantics). */
function addMonthsClamped(anchor: string, months: number) {
  const [y, m, d] = anchor.split("-").map(Number);
  const total = y * 12 + (m - 1) + months;
  const ty = Math.floor(total / 12);
  const tm = total % 12;
  const last = new Date(Date.UTC(ty, tm + 1, 0)).getUTCDate();
  return ymd(ty, tm, Math.min(d, last));
}

/**
 * Mirrors private.next_occurrence in the database: month and year steps are counted from the
 * anchor so that a rule starting on the 31st stays at month end.
 */
export function nextOccurrence(d: string, frequency: Frequency, n: number, anchor: string): string {
  const [y, m, day] = d.split("-").map(Number);
  const [ay, am] = anchor.split("-").map(Number);
  switch (frequency) {
    case "daily":
      return ymd(y, m - 1, day + n);
    case "weekly":
      return ymd(y, m - 1, day + 7 * n);
    case "monthly":
      return addMonthsClamped(anchor, y * 12 + m - (ay * 12 + am) + n);
    case "yearly":
      return addMonthsClamped(anchor, 12 * (y - ay + n));
  }
}
