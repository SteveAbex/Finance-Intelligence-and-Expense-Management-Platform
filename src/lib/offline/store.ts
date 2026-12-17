import { newDeviceKey, open, seal, type Sealed } from "./crypto";
import { offlineEntrySchema, type OfflineEntry, type OfflineReference } from "./entry";

const DB_NAME = "finance-offline";
const DB_VERSION = 1;

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

function openDb(): Promise<IDBDatabase> {
  const r = indexedDB.open(DB_NAME, DB_VERSION);
  r.onupgradeneeded = () => {
    const db = r.result;
    if (!db.objectStoreNames.contains("meta")) db.createObjectStore("meta");
    if (!db.objectStoreNames.contains("queue")) db.createObjectStore("queue");
  };
  return req(r);
}

async function withDb<T>(fn: (db: IDBDatabase) => Promise<T>): Promise<T> {
  const db = await openDb();
  try {
    return await fn(db);
  } finally {
    db.close();
  }
}

async function deviceKey(db: IDBDatabase): Promise<CryptoKey> {
  const existing = await req(db.transaction("meta").objectStore("meta").get("key"));
  if (existing) return existing as CryptoKey;
  const key = await newDeviceKey();
  const tx = db.transaction("meta", "readwrite");
  // add() fails if another tab saved a key first; then use that one.
  tx.objectStore("meta").add(key, "key");
  try {
    await done(tx);
    return key;
  } catch {
    return (await req(db.transaction("meta").objectStore("meta").get("key"))) as CryptoKey;
  }
}

export function offlineSupported() {
  return typeof indexedDB !== "undefined" && typeof crypto !== "undefined" && !!crypto.subtle;
}

export async function saveReference(ref: OfflineReference) {
  await withDb(async (db) => {
    const sealed = await seal(await deviceKey(db), ref);
    const tx = db.transaction("meta", "readwrite");
    tx.objectStore("meta").put(sealed, "reference");
    await done(tx);
  });
}

export async function loadReference(): Promise<OfflineReference | null> {
  return withDb(async (db) => {
    const sealed = (await req(db.transaction("meta").objectStore("meta").get("reference"))) as Sealed | undefined;
    if (!sealed) return null;
    try {
      return await open<OfflineReference>(await deviceKey(db), sealed);
    } catch {
      return null;
    }
  });
}

export async function enqueue(entry: OfflineEntry) {
  const valid = offlineEntrySchema.parse(entry);
  await withDb(async (db) => {
    const sealed = await seal(await deviceKey(db), valid);
    const tx = db.transaction("queue", "readwrite");
    tx.objectStore("queue").put(sealed, valid.id);
    await done(tx);
  });
}

/** Queued entries, oldest first. Records that cannot be decrypted or fail validation are skipped. */
export async function listQueue(ownerId?: string): Promise<OfflineEntry[]> {
  return withDb(async (db) => {
    const store = db.transaction("queue").objectStore("queue");
    const [keys, values] = await Promise.all([req(store.getAllKeys()), req(store.getAll())]);
    const key = await deviceKey(db);
    const out: OfflineEntry[] = [];
    for (let i = 0; i < keys.length; i++) {
      try {
        const parsed = offlineEntrySchema.safeParse(await open(key, values[i] as Sealed));
        if (parsed.success && (!ownerId || parsed.data.ownerId === ownerId)) out.push(parsed.data);
      } catch {
        // Unreadable record: leave it; clearOffline removes everything on sign-out.
      }
    }
    return out.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  });
}

export async function removeFromQueue(id: string) {
  await withDb(async (db) => {
    const tx = db.transaction("queue", "readwrite");
    tx.objectStore("queue").delete(id);
    await done(tx);
  });
}

/** Deletes everything this app keeps on the device: the key, cached accounts and queued entries. */
export async function clearOffline() {
  if (typeof indexedDB === "undefined") return;
  await new Promise<void>((resolve) => {
    const r = indexedDB.deleteDatabase(DB_NAME);
    r.onsuccess = r.onerror = r.onblocked = () => resolve();
  });
}
