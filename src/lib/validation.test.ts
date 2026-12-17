import { describe, expect, it } from "vitest";
import { isRealDate, passwordSchema, signUpSchema } from "./validation";

describe("passwordSchema", () => {
  it("accepts a strong password", () => expect(passwordSchema.safeParse("Lagos2026Money").success).toBe(true));
  it.each(["short1A", "alllowercase123", "ALLUPPERCASE123", "NoDigitsHereAtAll"])("rejects %s", (p) =>
    expect(passwordSchema.safeParse(p).success).toBe(false));
});

describe("signUpSchema", () => {
  it("requires terms acceptance and normalises email", () => {
    const ok = signUpSchema.safeParse({ fullName: " Ada Obi ", email: " ADA@Example.com ", password: "Lagos2026Money", acceptTerms: "on" });
    expect(ok.success && ok.data.email).toBe("ada@example.com");
    expect(ok.success && ok.data.fullName).toBe("Ada Obi");
    expect(signUpSchema.safeParse({ fullName: "Ada", email: "ada@example.com", password: "Lagos2026Money" }).success).toBe(false);
  });
});

describe("isRealDate", () => {
  it("rejects impossible dates", () => {
    expect(isRealDate("2026-02-29")).toBe(false);
    expect(isRealDate("2028-02-29")).toBe(true);
    expect(isRealDate("2026-04-31")).toBe(false);
  });
});
