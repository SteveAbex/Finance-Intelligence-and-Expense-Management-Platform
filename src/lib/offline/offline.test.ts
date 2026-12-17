import "fake-indexeddb/auto";
import { describe, expect, it, beforeEach } from "vitest";
import { newDeviceKey, open, seal } from "./crypto";
import { offlineEntrySchema, toTransactionInput, type OfflineEntry } from "./entry";
import { clearOffline, enqueue, listQueue, loadReference, removeFromQueue, saveReference } from "./store";

const owner = "11111111-1111-4111-8111-111111111111";
const other = "22222222-2222-4222-8222-222222222222";
const walletA = "33333333-3333-4333-8333-333333333333";
const walletB = "44444444-4444-4444-8444-444444444444";

function entry(over: Partial<OfflineEntry> = {}): OfflineEntry {
  return offlineEntrySchema.parse({
    id: crypto.randomUUID(),
    ownerId: owner,
    createdAt: new Date().toISOString(),
    kind: "expense",
    occurredOn: "2026-12-17",
    description: "Suya at Wuse",
    amount: "4,500",
    walletId: walletA,
    ...over,
  });
}

describe("device encryption", () => {
  it("round-trips and keeps the plaintext out of the stored record", async () => {
    const key = await newDeviceKey();
    const sealed = await seal(key, { description: "Rent", amount: "450000" });
    expect(new TextDecoder().decode(sealed.data)).not.toContain("Rent");
    expect(await open(key, sealed)).toEqual({ description: "Rent", amount: "450000" });
  });

  it("uses a fresh IV for each record and a non-extractable key", async () => {
    const key = await newDeviceKey();
    const a = await seal(key, 1);
    const b = await seal(key, 1);
    expect(Buffer.from(a.iv).equals(Buffer.from(b.iv))).toBe(false);
    expect(key.extractable).toBe(false);
    await expect(crypto.subtle.exportKey("raw", key)).rejects.toThrow();
  });

  it("fails to open with another key or after tampering", async () => {
    const sealed = await seal(await newDeviceKey(), "x");
    await expect(open(await newDeviceKey(), sealed)).rejects.toThrow();
    const key = await newDeviceKey();
    const s2 = await seal(key, "x");
    new Uint8Array(s2.data)[0] ^= 1;
    await expect(open(key, s2)).rejects.toThrow();
  });
});

describe("offline entry mapping", () => {
  const cur = (id: string) => ({ [walletA]: "NGN", [walletB]: "USD" })[id];
  it("expense uses the from account and its currency", () => {
    const m = toTransactionInput(entry(), cur);
    expect(m).toMatchObject({ kind: "expense", fromWalletId: walletA, currency: "NGN", amount: "4,500" });
    expect(m).not.toHaveProperty("toWalletId");
  });
  it("income goes into the chosen account", () => {
    expect(toTransactionInput(entry({ kind: "income" }), cur)).toMatchObject({ toWalletId: walletA, currency: "NGN" });
  });
  it("transfer carries both accounts, the received amount and no category", () => {
    const m = toTransactionInput(entry({ kind: "transfer", toWalletId: walletB, toAmount: "3", categoryId: walletA }), cur);
    expect(m).toMatchObject({ fromWalletId: walletA, toWalletId: walletB, toAmount: "3", categoryId: "" });
  });
  it("rejects malformed entries", () => {
    expect(offlineEntrySchema.safeParse({ ...entry(), id: "nope" }).success).toBe(false);
    expect(offlineEntrySchema.safeParse({ ...entry(), kind: "adjustment" }).success).toBe(false);
    expect(offlineEntrySchema.safeParse({ ...entry(), description: " " }).success).toBe(false);
  });
});

describe("on-device queue", () => {
  beforeEach(async () => clearOffline());

  it("stores entries encrypted, lists them oldest first and removes them", async () => {
    const first = entry({ createdAt: "2026-12-17T08:00:00.000Z", description: "First" });
    const second = entry({ createdAt: "2026-12-17T09:00:00.000Z", description: "Second" });
    await enqueue(second);
    await enqueue(first);
    expect((await listQueue(owner)).map((e) => e.description)).toEqual(["First", "Second"]);
    await removeFromQueue(first.id);
    expect((await listQueue(owner)).map((e) => e.description)).toEqual(["Second"]);
  });

  it("only returns the signed-in person's entries", async () => {
    await enqueue(entry());
    await enqueue(entry({ ownerId: other }));
    expect(await listQueue(owner)).toHaveLength(1);
    expect(await listQueue()).toHaveLength(2);
  });

  it("re-saving an entry with an error replaces it rather than duplicating", async () => {
    const e = entry();
    await enqueue(e);
    await enqueue({ ...e, error: "Choose the account the money came from" });
    const list = await listQueue(owner);
    expect(list).toHaveLength(1);
    expect(list[0].error).toMatch(/account/);
  });

  it("keeps the account list and wipes everything on sign-out", async () => {
    await saveReference({ ownerId: owner, savedAt: "2026-12-17T08:00:00.000Z", wallets: [{ id: walletA, name: "GTBank", currency: "NGN" }], categories: [] });
    await enqueue(entry());
    expect((await loadReference())?.wallets[0].name).toBe("GTBank");
    await clearOffline();
    expect(await loadReference()).toBeNull();
    expect(await listQueue()).toHaveLength(0);
  });
});
