import { describe, expect, it } from "vitest";
import { nextOccurrence, parseRecurrence } from "./recurrence";

describe("nextOccurrence", () => {
  it("keeps month-end anchors at month end", () => {
    const a = "2026-01-31";
    const seq = [a];
    for (let i = 0; i < 4; i++) seq.push(nextOccurrence(seq[seq.length - 1], "monthly", 1, a));
    expect(seq).toEqual(["2026-01-31", "2026-02-28", "2026-03-31", "2026-04-30", "2026-05-31"]);
  });
  it("handles weeks across year end and leap years", () => {
    expect(nextOccurrence("2026-12-28", "weekly", 1, "2026-12-28")).toBe("2027-01-04");
    expect(nextOccurrence("2028-02-29", "yearly", 1, "2028-02-29")).toBe("2029-02-28");
    expect(nextOccurrence("2029-02-28", "yearly", 1, "2028-02-29")).toBe("2030-02-28");
    expect(nextOccurrence("2026-01-15", "monthly", 3, "2026-01-15")).toBe("2026-04-15");
  });
  it("parses recurrence options", () => {
    expect(parseRecurrence("monthly:1")).toEqual({ frequency: "monthly", interval: 1 });
    expect(parseRecurrence("")).toBeNull();
    expect(parseRecurrence("hourly:1")).toBeNull();
    expect(parseRecurrence("weekly:0")).toBeNull();
  });
});
