import { describe, expect, it } from "vitest";
import { todayIn } from "./dates";

describe("todayIn", () => {
  it("uses the user's time zone, not UTC", () => {
    const lateUtc = new Date("2026-12-31T23:30:00Z");
    expect(todayIn("Africa/Lagos", lateUtc)).toBe("2027-01-01");
    expect(todayIn("America/New_York", lateUtc)).toBe("2026-12-31");
  });
});
