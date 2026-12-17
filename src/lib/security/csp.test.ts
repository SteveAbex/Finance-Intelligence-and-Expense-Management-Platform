import { describe, expect, it } from "vitest";
import { buildCsp, makeNonce } from "./csp";

describe("content security policy", () => {
  it("allows only nonce-carrying scripts in production", () => {
    const csp = buildCsp("abc123", { dev: false, supabaseUrl: "https://xyz.supabase.co", https: true });
    expect(csp).toContain("script-src 'self' 'nonce-abc123' 'strict-dynamic';");
    expect(csp).not.toContain("unsafe-eval");
    expect(csp).not.toMatch(/script-src[^;]*unsafe-inline/);
    expect(csp).toContain("connect-src 'self' https://xyz.supabase.co wss://xyz.supabase.co");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("worker-src 'self'");
    expect(csp).toContain("upgrade-insecure-requests");
  });
  it("allows eval only in development (React Refresh) and keeps http locally", () => {
    const csp = buildCsp("n", { dev: true, supabaseUrl: "http://127.0.0.1:54321" });
    expect(csp).toContain("'unsafe-eval'");
    expect(csp).toContain("ws://127.0.0.1:54321");
    expect(csp).not.toContain("upgrade-insecure-requests");
  });
  it("makes a different 128-bit nonce each time", () => {
    const a = makeNonce();
    expect(atob(a)).toHaveLength(16);
    expect(makeNonce()).not.toBe(a);
  });
});
