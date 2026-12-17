import { describe, expect, it } from "vitest";
import { formatMinor, minorToInput, MoneyParseError, parseMoneyToMinor } from "./money";

const NGN = { code: "NGN", minor_units: 2, symbol: "₦" };
const XOF = { code: "XOF", minor_units: 0, symbol: "CFA" };

describe("parseMoneyToMinor", () => {
  it.each([
    ["2500", 250000n],
    ["2,500", 250000n],
    ["2,500.5", 250050n],
    ["2 500.05", 250005n],
    ["₦1,250.50", 125050n],
    ["0", 0n],
    ["0.01", 1n],
    [".5", 50n],
    ["650000", 65000000n],
  ])("parses %s as %s kobo", (input, expected) => {
    expect(parseMoneyToMinor(input, 2)).toBe(expected);
  });

  it("rejects more decimals than the currency allows instead of rounding", () => {
    expect(() => parseMoneyToMinor("10.555", 2)).toThrow(MoneyParseError);
    expect(() => parseMoneyToMinor("10.5", 0)).toThrow("This currency has no decimal places");
  });

  it("rejects negatives unless allowed", () => {
    expect(() => parseMoneyToMinor("-300", 2)).toThrow("Amount cannot be negative");
    expect(parseMoneyToMinor("-300", 2, { allowNegative: true })).toBe(-30000n);
  });

  it("rejects empty, malformed and oversized input", () => {
    expect(() => parseMoneyToMinor("", 2)).toThrow("Enter an amount");
    expect(() => parseMoneyToMinor("12.3.4", 2)).toThrow(MoneyParseError);
    expect(() => parseMoneyToMinor("abc", 2)).toThrow(MoneyParseError);
    expect(() => parseMoneyToMinor("1e5", 2)).toThrow(MoneyParseError);
    expect(() => parseMoneyToMinor("99999999999999999", 2)).toThrow("Amount is too large");
  });

  it("handles zero-decimal currencies", () => {
    expect(parseMoneyToMinor("15000", 0)).toBe(15000n);
  });
});

describe("formatMinor", () => {
  it("formats kobo as naira with grouping", () => {
    expect(formatMinor(125050n, NGN)).toBe("₦1,250.50");
    expect(formatMinor(65000000, NGN)).toBe("₦650,000.00");
    expect(formatMinor(-30000n, NGN)).toBe("-₦300.00");
    expect(formatMinor(5n, NGN)).toBe("₦0.05");
  });
  it("formats zero-decimal currencies", () => {
    expect(formatMinor(15000n, XOF)).toBe("CFA15,000");
  });
  it("round-trips through input form", () => {
    for (const v of [0n, 1n, 99n, 100n, 125050n, -30000n]) {
      expect(parseMoneyToMinor(minorToInput(v, 2), 2, { allowNegative: true })).toBe(v);
    }
  });
});
