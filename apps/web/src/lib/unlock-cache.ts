import { bytesToHex, hexToBytes, isHex, type Address, type Hex } from "viem";

/**
 * Lets a reload in the same tab reopen the vault without asking the wallet again, without
 * keeping the unlock signature readable anywhere.
 *
 * Each tab gets a random id in its sessionStorage. Under that id, IndexedDB holds an AES-GCM
 * key made with `extractable: false`, so no script can read its bytes; the vault signature
 * sealed under it sits in the tab's sessionStorage. Both halves are needed: closing the tab
 * drops the sealed half, and Lock drops both. A key left behind by a closed tab is deleted
 * after {@link KEY_TTL_MS}.
 *
 * The pool signature is never kept. It yields the Privacy Pools keys for every note, past and
 * future, and can't be revoked, so after a reload the wallet is asked for it again when the
 * pool is next needed.
 */

const TAB_KEY = "underpass:tab";
const SEALED_KEY = (owner: string) => `underpass:sealed:${owner.toLowerCase()}`;
/** The format before Dec 24: both signatures in plain text. Removed on load. */
const LEGACY_PREFIX = "underpass:unlock:";
const DB = "underpass-session";
const STORE = "keys";
const DB_VERSION = 1;
/** A tab's key is dropped once it hasn't been used for this long. */
export const KEY_TTL_MS = 12 * 60 * 60 * 1000;

type KeyRecord = { key: CryptoKey; at: number };

const enc = new TextEncoder();
const dec = new TextDecoder();

function session(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

function tabId(create: boolean): string | null {
  const s = session();
  if (!s) return null;
  let id = s.getItem(TAB_KEY);
  if (!id && create) {
    id = crypto.randomUUID();
    s.setItem(TAB_KEY, id);
  }
  return id;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, DB_VERSION);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB unavailable"));
  });
}

async function withStore<T>(
  mode: IDBTransactionMode,
  run: (s: IDBObjectStore) => IDBRequest<T> | void,
): Promise<T | undefined> {
  const db = await openDb();
  try {
    return await new Promise<T | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = run(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req ? req.result : undefined);
      tx.onerror = () => reject(tx.error ?? new Error("IndexedDB request failed"));
      tx.onabort = () => reject(tx.error ?? new Error("IndexedDB request aborted"));
    });
  } finally {
    db.close();
  }
}

/** Deletes the plain-text signatures older builds kept in sessionStorage. */
export function clearLegacyUnlocks(): void {
  const s = session();
  if (!s) return;
  try {
    for (let i = s.length - 1; i >= 0; i--) {
      const k = s.key(i);
      if (k?.startsWith(LEGACY_PREFIX)) s.removeItem(k);
    }
  } catch {
    // Storage blocked: nothing was kept.
  }
}

/** Whether this tab has a sealed vault signature for `owner`; says nothing of whether it opens. */
export function hasRememberedUnlock(owner: Address): boolean {
  try {
    return Boolean(session()?.getItem(SEALED_KEY(owner)) && tabId(false));
  } catch {
    return false;
  }
}

async function tabKey(create: boolean): Promise<CryptoKey | null> {
  const id = tabId(create);
  if (!id) return null;
  const found = await withStore<KeyRecord | undefined>("readonly", (s) => s.get(id));
  if (found?.key) {
    // Still in use: push its expiry back.
    await withStore("readwrite", (s) => s.put({ key: found.key, at: Date.now() }, id));
    return found.key;
  }
  if (!create) return null;
  const key = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, [
    "encrypt",
    "decrypt",
  ]);
  await withStore("readwrite", (s) => s.put({ key, at: Date.now() } satisfies KeyRecord, id));
  return key;
}

/** Seals the vault signature for this tab, once the vault has opened with it. */
export async function rememberVaultUnlock(owner: Address, signature: Hex): Promise<void> {
  try {
    const key = await tabKey(true);
    const s = session();
    if (!key || !s) return;
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const sealed = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv, additionalData: enc.encode(owner.toLowerCase()) },
      key,
      enc.encode(signature),
    );
    s.setItem(SEALED_KEY(owner), `${bytesToHex(iv)}.${bytesToHex(new Uint8Array(sealed))}`);
  } catch {
    // Storage blocked: the next reload asks again.
  }
}

/** The vault signature this tab sealed for `owner`, or null (the next unlock asks the wallet). */
export async function recallVaultUnlock(owner: Address): Promise<Hex | null> {
  try {
    const raw = session()?.getItem(SEALED_KEY(owner));
    if (!raw) return null;
    const [iv, data] = raw.split(".");
    if (!iv || !data || !isHex(iv) || !isHex(data)) return null;
    const key = await tabKey(false);
    if (!key) return null;
    const plain = await crypto.subtle.decrypt(
      {
        name: "AES-GCM",
        iv: new Uint8Array(hexToBytes(iv)),
        additionalData: enc.encode(owner.toLowerCase()),
      },
      key,
      new Uint8Array(hexToBytes(data)),
    );
    const sig = dec.decode(plain);
    return isHex(sig) ? sig : null;
  } catch {
    return null;
  }
}

/** Marks this tab's key as still in use, so an open session outlives the TTL. */
export async function touchUnlockKey(): Promise<void> {
  await tabKey(false).catch(() => null);
}

/** Lock: this tab's key and sealed signatures go, so a reload asks the wallet again. */
export async function forgetUnlocks(): Promise<void> {
  const s = session();
  const id = tabId(false);
  try {
    if (s) {
      for (let i = s.length - 1; i >= 0; i--) {
        const k = s.key(i);
        if (k?.startsWith("underpass:sealed:") || k?.startsWith(LEGACY_PREFIX)) s.removeItem(k);
      }
      s.removeItem(TAB_KEY);
    }
  } catch {
    // Storage blocked: nothing was kept.
  }
  if (id) await withStore("readwrite", (st) => st.delete(id)).catch(() => undefined);
}

/** Deletes keys no tab has used for {@link KEY_TTL_MS}: those of tabs closed without Lock. */
export async function pruneUnlockKeys(now = Date.now()): Promise<void> {
  await withStore("readwrite", (s) => {
    const req = s.openCursor();
    req.onsuccess = () => {
      const c = req.result;
      if (!c) return;
      const v = c.value as Partial<KeyRecord> | undefined;
      const stale = typeof v?.at !== "number" || now - v.at > KEY_TTL_MS;
      if (stale) c.delete();
      c.continue();
    };
  }).catch(() => undefined);
}
