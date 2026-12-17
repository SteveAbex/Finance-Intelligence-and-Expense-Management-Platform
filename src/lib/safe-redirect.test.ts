import { describe, expect, it } from "vitest";
import { safeNextPath } from "./safe-redirect";

describe("safeNextPath", () => {
  it("allows same-site paths", () => {
    expect(safeNextPath("/settings/profile")).toBe("/settings/profile");
    expect(safeNextPath("/home?tab=1")).toBe("/home?tab=1");
  });
  it.each(["https://evil.com", "//evil.com", "/\\evil.com", "javascript:alert(1)", "/x\nSet-Cookie:a", "", null, 42, "/auth/confirm", "/sign-in"])(
    "rejects %s",
    (v) => expect(safeNextPath(v)).toBe("/home"),
  );
});
