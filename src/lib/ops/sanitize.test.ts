import { describe, expect, it } from "vitest";
import { errorRow, sanitizeRoute } from "./sanitize";

describe("error logging keeps no personal data", () => {
  it("drops query strings and replaces ids", () => {
    expect(sanitizeRoute("/transactions/3f2a1b4c-1111-4222-8333-444455556666/edit?q=salary&email=a@b.com")).toBe("/transactions/[id]/edit");
    expect(sanitizeRoute("/admin/audit/12345#x")).toBe("/admin/audit/[n]");
    expect(sanitizeRoute(undefined)).toBeNull();
  });
  it("stores only the error type and digest, never the message", () => {
    const e = Object.assign(new TypeError("balance for Ada is ₦5,000"), { digest: "123abc" });
    expect(errorRow("server", "/home?period=month", e)).toEqual({ source: "server", route: "/home", error_name: "TypeError", digest: "123abc" });
  });
});
