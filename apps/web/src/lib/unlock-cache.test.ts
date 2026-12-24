import { IDBFactory } from "fake-indexeddb";
import { beforeEach, describe, expect, it } from "vitest";
import type { Hex } from "viem";

class MemoryStorage {
  private m = new Map<string, string>();
  get length() {
    return this.m.size;
  }
  key(i: number) {
    return [...this.m.keys()][i] ?? null;
  }
  getItem(k: string) {
    return this.m.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.m.set(k, v);
  }
  removeItem(k: string) {
    this.m.delete(k);
  }
  values() {
    return [...this.m.values()];
  }
}

let storage: MemoryStorage;
beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  storage = new MemoryStorage();
  (globalThis as { window?: unknown }).window = { sessionStorage: storage };
});

const {
  clearLegacyUnlocks,
  forgetUnlocks,
  hasRememberedUnlock,
  KEY_TTL_MS,
  pruneUnlockKeys,
  recallVaultUnlock,
  rememberVaultUnlock,
} = await import("./unlock-cache");

const OWNER = "0x00000000000000000000000000000000000000aA";
const SIG = `0x${"ab".repeat(65)}` as Hex;

function readKeys(): Promise<{ key: CryptoKey; at: number }[]> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("underpass-session", 1);
    req.onsuccess = () => {
      const get = req.result.transaction("keys").objectStore("keys").getAll();
      get.onsuccess = () => {
        resolve(get.result as { key: CryptoKey; at: number }[]);
        req.result.close();
      };
      get.onerror = () => reject(get.error);
    };
    req.onerror = () => reject(req.error);
  });
}

describe("unlock cache", () => {
  it("brings the vault signature back in the same tab, never in plain text", async () => {
    await rememberVaultUnlock(OWNER, SIG);
    expect(hasRememberedUnlock(OWNER)).toBe(true);
    expect(await recallVaultUnlock(OWNER)).toBe(SIG);
    // Nothing in sessionStorage reads as the signature.
    for (const v of storage.values()) expect(v).not.toContain("ab".repeat(65));
    // The key that seals it can't be read out.
    const [rec] = await readKeys();
    expect(rec?.key.extractable).toBe(false);
    await expect(crypto.subtle.exportKey("raw", rec!.key)).rejects.toThrow();
  });

  it("opens nothing for another wallet or after the tab's half is gone", async () => {
    await rememberVaultUnlock(OWNER, SIG);
    expect(await recallVaultUnlock("0x00000000000000000000000000000000000000bB")).toBeNull();
    // A new tab: same IndexedDB, empty sessionStorage.
    (globalThis as { window?: unknown }).window = { sessionStorage: new MemoryStorage() };
    expect(await recallVaultUnlock(OWNER)).toBeNull();
  });

  it("forgets the key and the sealed signature on Lock", async () => {
    await rememberVaultUnlock(OWNER, SIG);
    await forgetUnlocks();
    expect(hasRememberedUnlock(OWNER)).toBe(false);
    expect(await recallVaultUnlock(OWNER)).toBeNull();
    expect(await readKeys()).toEqual([]);
    expect(storage.length).toBe(0);
  });

  it("deletes the plain-text signatures older builds kept", () => {
    storage.setItem(`underpass:unlock:${OWNER.toLowerCase()}`, JSON.stringify({ vault: SIG }));
    storage.setItem("other", "kept");
    clearLegacyUnlocks();
    expect(storage.getItem(`underpass:unlock:${OWNER.toLowerCase()}`)).toBeNull();
    expect(storage.getItem("other")).toBe("kept");
  });

  it("drops keys no tab has used for 12 hours", async () => {
    await rememberVaultUnlock(OWNER, SIG);
    await pruneUnlockKeys(Date.now() + KEY_TTL_MS - 60_000);
    expect(await readKeys()).toHaveLength(1);
    await pruneUnlockKeys(Date.now() + KEY_TTL_MS + 60_000);
    expect(await readKeys()).toEqual([]);
    expect(await recallVaultUnlock(OWNER)).toBeNull();
  });
});
