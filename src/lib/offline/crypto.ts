/**
 * Encryption for data kept on the device. The key is generated in the browser as non-extractable, so
 * script can use it but never read it out; it is stored in IndexedDB alongside the encrypted records
 * and deleted on sign-out. This protects against casual inspection of browser storage and copied files,
 * not against code running in this origin (which the CSP guards).
 */
export async function newDeviceKey(): Promise<CryptoKey> {
  return crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

export type Sealed = { iv: Uint8Array; data: ArrayBuffer };

export async function seal(key: CryptoKey, value: unknown): Promise<Sealed> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(JSON.stringify(value)));
  return { iv, data };
}

export async function open<T = unknown>(key: CryptoKey, sealed: Sealed): Promise<T> {
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: sealed.iv as Uint8Array<ArrayBuffer> }, key, sealed.data);
  return JSON.parse(new TextDecoder().decode(plain)) as T;
}
