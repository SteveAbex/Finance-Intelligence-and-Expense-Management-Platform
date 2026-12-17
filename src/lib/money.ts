/**
 * Money helpers. Amounts are always integer minor units (kobo, cents) paired with a currency.
 * Never use floating point for money.
 */

export type CurrencyInfo = { code: string; minor_units: number; symbol?: string };

export class MoneyParseError extends Error {}

const MAX_MINOR = 1_000_000_000_000_000n; // matches the database check constraint

/**
 * Parses user input such as "1,250.50", "₦ 2500", "-300" into minor units.
 * Rejects more decimal places than the currency allows instead of rounding silently.
 */
export function parseMoneyToMinor(input: string, minorUnits: number, opts: { allowNegative?: boolean } = {}): bigint {
  if (!Number.isInteger(minorUnits) || minorUnits < 0 || minorUnits > 4) {
    throw new MoneyParseError("Unsupported currency precision");
  }
  const cleaned = input.trim().replace(/[\s,_]/g, "").replace(/^[^\d\-.]+/, "");
  if (cleaned === "") throw new MoneyParseError("Enter an amount");
  const match = /^(-)?(\d+)(?:\.(\d+))?$/.exec(cleaned) ?? /^(-)?()\.(\d+)$/.exec(cleaned);
  if (!match) throw new MoneyParseError("Enter a valid amount, for example 2,500.00");
  const [, sign, whole, frac = ""] = match;
  if (sign && !opts.allowNegative) throw new MoneyParseError("Amount cannot be negative");
  if (frac.length > minorUnits) {
    throw new MoneyParseError(
      minorUnits === 0 ? "This currency has no decimal places" : `Use at most ${minorUnits} decimal places`,
    );
  }
  const minor = BigInt(whole || "0") * 10n ** BigInt(minorUnits) + BigInt((frac + "0".repeat(minorUnits)).slice(0, minorUnits) || "0");
  if (minor > MAX_MINOR) throw new MoneyParseError("Amount is too large");
  return sign ? -minor : minor;
}

/** Formats minor units for display, e.g. 125050n NGN -> "₦1,250.50". */
export function formatMinor(minor: bigint | number | string, currency: CurrencyInfo, locale = "en-NG"): string {
  const value = BigInt(minor);
  const negative = value < 0n;
  const abs = negative ? -value : value;
  const factor = 10n ** BigInt(currency.minor_units);
  const whole = abs / factor;
  const frac = abs % factor;
  const wholeText = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(whole);
  const fracText = currency.minor_units > 0 ? "." + frac.toString().padStart(currency.minor_units, "0") : "";
  const symbol = currency.symbol ?? currency.code + " ";
  return `${negative ? "-" : ""}${symbol}${wholeText}${fracText}`;
}

/** Converts minor units to a plain decimal string for form inputs, e.g. 125050n -> "1250.50". */
export function minorToInput(minor: bigint | number | string, minorUnits: number): string {
  const value = BigInt(minor);
  const negative = value < 0n;
  const abs = negative ? -value : value;
  const factor = 10n ** BigInt(minorUnits);
  const frac = minorUnits > 0 ? "." + (abs % factor).toString().padStart(minorUnits, "0") : "";
  return `${negative ? "-" : ""}${abs / factor}${frac}`;
}
