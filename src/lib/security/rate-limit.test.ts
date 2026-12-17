import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({}) }));

const { limitKey, LIMITS } = await import("./rate-limit");

describe("rate-limit keys", () => {
  it("never contain the email or IP address and are stable per subject", () => {
    const k = limitKey("signInFailEmail", "Ada@Example.com ", "secret-1");
    expect(k).toMatch(/^signInFailEmail:[A-Za-z0-9_-]{32}$/);
    expect(k).not.toContain("ada");
    expect(limitKey("signInFailEmail", "ada@example.com", "secret-1")).toBe(k);
    expect(limitKey("signInFailEmail", "ada@example.com", "secret-2")).not.toBe(k);
    expect(limitKey("signInFailIp", "ada@example.com", "secret-1")).not.toBe(k);
  });
  it("has sane limits", () => {
    for (const l of Object.values(LIMITS)) {
      expect(l.limit).toBeGreaterThan(0);
      expect(l.windowSeconds).toBeLessThanOrEqual(86400);
    }
  });
});
