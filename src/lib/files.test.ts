import { describe, expect, it } from "vitest";
import { safeFileName, sniffReceiptType } from "./files";

const b = (...n: number[]) => new Uint8Array(n);

describe("sniffReceiptType", () => {
  it("recognises allowed types by magic bytes", () => {
    expect(sniffReceiptType(b(0xff, 0xd8, 0xff, 0xe0))).toBe("image/jpeg");
    expect(sniffReceiptType(b(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))).toBe("image/png");
    expect(sniffReceiptType(b(0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50))).toBe("image/webp");
    expect(sniffReceiptType(new TextEncoder().encode("%PDF-1.7"))).toBe("application/pdf");
  });
  it("rejects anything else, including HTML or SVG renamed to .jpg", () => {
    expect(sniffReceiptType(new TextEncoder().encode("<svg onload=alert(1)>"))).toBeNull();
    expect(sniffReceiptType(new TextEncoder().encode("<html>"))).toBeNull();
    expect(sniffReceiptType(b())).toBeNull();
  });
});

describe("safeFileName", () => {
  it("strips paths and unsafe characters", () => {
    expect(safeFileName("../../etc/passwd")).toBe("passwd");
    expect(safeFileName("C:\\Users\\me\\receipt<1>.pdf")).toBe("receipt1.pdf");
    expect(safeFileName("")).toBe("file");
  });
});
