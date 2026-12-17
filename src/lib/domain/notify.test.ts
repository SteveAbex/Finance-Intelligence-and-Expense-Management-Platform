import { describe, expect, it } from "vitest";
import { decide, discreet, fyQuarter, inQuietHours, localNow, renderEmail, scheduledDue, type Pref } from "@/lib/domain/notify";

const pref = (type: string, send_at: string | null = "09:00", enabled = true): Pref => ({ type, enabled, channels: ["in_app", "email"], send_at, threshold_minor: null });

describe("time and quiet hours", () => {
  it("converts UTC to Lagos local time", () => {
    expect(localNow(new Date("2026-12-17T22:30:00Z"), "Africa/Lagos")).toEqual({ date: "2026-12-17", time: "23:30" });
    expect(localNow(new Date("2026-12-31T23:30:00Z"), "Africa/Lagos")).toEqual({ date: "2027-01-01", time: "00:30" });
  });
  it("quiet hours wrap past midnight", () => {
    expect(inQuietHours("23:00", "22:00", "07:00")).toBe(true);
    expect(inQuietHours("06:59", "22:00", "07:00")).toBe(true);
    expect(inQuietHours("07:00", "22:00", "07:00")).toBe(false);
    expect(inQuietHours("13:00", "12:00", "14:00")).toBe(true);
    expect(inQuietHours("13:00", "00:00", "00:00")).toBe(false);
  });
});

describe("financial-year quarters", () => {
  it("calendar quarters", () => {
    expect(fyQuarter("2026-12-17")).toEqual({ start: "2026-10-01", end: "2026-12-31", label: "2026-Q4" });
    expect(fyQuarter("2026-01-01")).toEqual({ start: "2026-01-01", end: "2026-03-31", label: "2026-Q1" });
  });
  it("an April financial year", () => {
    expect(fyQuarter("2026-12-17", 4)).toEqual({ start: "2026-10-01", end: "2026-12-31", label: "FY2026-Q3" });
    expect(fyQuarter("2027-02-10", 4)).toEqual({ start: "2027-01-01", end: "2027-03-31", label: "FY2026-Q4" });
  });
});

describe("what is due", () => {
  it("daily summary only after its time", () => {
    expect(scheduledDue([pref("daily_summary", "20:00")], { date: "2026-12-17", time: "19:59" })).toEqual([]);
    expect(scheduledDue([pref("daily_summary", "20:00")], { date: "2026-12-17", time: "20:00" })[0]).toMatchObject({ periodKey: "2026-12-17", from: "2026-12-17" });
  });
  it("weekly summary covers last Monday to Sunday, from Monday's send time", () => {
    // 2026-12-14 is a Monday.
    expect(scheduledDue([pref("weekly_summary", "18:00")], { date: "2026-12-14", time: "17:00" })).toEqual([]);
    const [w] = scheduledDue([pref("weekly_summary", "18:00")], { date: "2026-12-17", time: "08:00" });
    expect(w).toMatchObject({ from: "2026-12-07", to: "2026-12-13", periodKey: "2026-12-07" });
  });
  it("monthly summary covers the previous month", () => {
    expect(scheduledDue([pref("monthly_summary")], { date: "2026-12-01", time: "08:00" })).toEqual([]);
    expect(scheduledDue([pref("monthly_summary")], { date: "2026-12-01", time: "09:00" })[0]).toMatchObject({ from: "2026-11-01", to: "2026-11-30", periodKey: "2026-11" });
  });
  it("quarterly report covers the previous financial-year quarter", () => {
    expect(scheduledDue([pref("quarterly_report")], { date: "2026-12-17", time: "10:00" })[0]).toMatchObject({ from: "2026-07-01", to: "2026-09-30", periodKey: "2026-Q3" });
  });
  it("disabled and event-only types are not scheduled", () => {
    expect(scheduledDue([pref("daily_summary", "00:00", false), pref("budget_alert", null)], { date: "2026-12-17", time: "12:00" })).toEqual([]);
  });
  it("upcoming payments look at tomorrow", () => {
    expect(scheduledDue([pref("upcoming_recurring", "08:00")], { date: "2026-12-31", time: "08:00" })[0]).toMatchObject({ from: "2027-01-01", periodKey: "2026-12-31" });
  });
});

describe("channel decisions", () => {
  const base = { inQuiet: false, pushSentToday: 0, pushCap: 5, hasPushDevice: true, hasEmail: true, belowThreshold: false, empty: false };
  it("push waits during quiet hours (not recorded, so it is retried)", () => {
    expect(decide({ ...base, channel: "push", inQuiet: true })).toEqual({ send: false, record: false, reason: "quiet_hours" });
  });
  it("email is not held by quiet hours", () => {
    expect(decide({ ...base, channel: "email", inQuiet: true })).toEqual({ send: true });
  });
  it("at most 5 pushes a day", () => {
    expect(decide({ ...base, channel: "push", pushSentToday: 4 })).toEqual({ send: true });
    expect(decide({ ...base, channel: "push", pushSentToday: 5 })).toMatchObject({ send: false, record: true, reason: "daily_cap" });
  });
  it("skips below the user's threshold, empty periods and missing devices", () => {
    expect(decide({ ...base, channel: "email", belowThreshold: true })).toMatchObject({ reason: "below_threshold" });
    expect(decide({ ...base, channel: "email", empty: true })).toMatchObject({ reason: "nothing_to_report" });
    expect(decide({ ...base, channel: "push", hasPushDevice: false })).toMatchObject({ reason: "no_device" });
  });
});

describe("wording", () => {
  it("discreet messages contain no amounts", () => {
    const m = discreet("weekly_summary", "week of 7 Dec 2026", "/home");
    expect(JSON.stringify(m)).not.toMatch(/₦|\d{2,},\d{3}/);
    expect(m.amountsShown).toBe(false);
  });
  it("emails escape HTML and use an absolute link", () => {
    const { html, text } = renderEmail({ title: "Hi <b>", lines: ["## Head", "A & B"], url: "/home", amountsShown: true }, "https://app.example.com", "Finance Intelligence");
    expect(html).toContain("Hi &lt;b&gt;");
    expect(html).toContain("A &amp; B");
    expect(html).toContain("https://app.example.com/home");
    expect(text).toContain("Open: https://app.example.com/home");
  });
});
