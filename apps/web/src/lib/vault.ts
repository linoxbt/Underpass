import { hexToBytes, type Address, type Hex } from "viem";
import { fromJson, toJson } from "./serialize";

const DB_NAME = "underpass";
const STORE = "vault";
const enc = new TextEncoder();
const dec = new TextDecoder();

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB open failed"));
  });
}

function tx<T>(
  db: IDBDatabase,
  mode: IDBTransactionMode,
  run: (s: IDBObjectStore) => IDBRequest<T>,
) {
  return new Promise<T>((resolve, reject) => {
    const req = run(db.transaction(STORE, mode).objectStore(STORE));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB request failed"));
  });
}

type Sealed = { iv: Uint8Array<ArrayBuffer>; data: ArrayBuffer };

/**
 * Encrypted key-value store in IndexedDB. The AES-GCM key comes from a wallet signature
 * through HKDF and never leaves memory, so stored one-time keys, pool account exports and
 * transfer records can't be read without the wallet signing again.
 */
export class Vault {
  private constructor(
    private readonly db: IDBDatabase,
    private readonly key: CryptoKey,
    readonly owner: Address,
  ) {}

  static async open(owner: Address, signature: Hex): Promise<Vault> {
    const ikm = await crypto.subtle.importKey(
      "raw",
      new Uint8Array(hexToBytes(signature)),
      "HKDF",
      false,
      ["deriveKey"],
    );
    const key = await crypto.subtle.deriveKey(
      {
        name: "HKDF",
        hash: "SHA-256",
        salt: enc.encode("underpass/vault/v1"),
        info: enc.encode(owner.toLowerCase()),
      },
      ikm,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"],
    );
    return new Vault(await openDb(), key, owner);
  }

  private id(name: string): string {
    return `${this.owner.toLowerCase()}:${name}`;
  }

  async put(name: string, value: unknown): Promise<void> {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const data = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv, additionalData: enc.encode(this.id(name)) },
      this.key,
      enc.encode(toJson(value)),
    );
    const sealed: Sealed = { iv, data };
    await tx(this.db, "readwrite", (s) => s.put(sealed, this.id(name)));
  }

  async get<T>(name: string): Promise<T | undefined> {
    const sealed = await tx<Sealed | undefined>(this.db, "readonly", (s) => s.get(this.id(name)));
    if (!sealed) return undefined;
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: sealed.iv, additionalData: enc.encode(this.id(name)) },
      this.key,
      sealed.data,
    );
    return fromJson<T>(dec.decode(plain));
  }

  async delete(name: string): Promise<void> {
    await tx(this.db, "readwrite", (s) => s.delete(this.id(name)));
  }

  /** Names stored under a prefix for this owner, such as every `transfer/` record. */
  async list(prefix: string): Promise<string[]> {
    const keys = await tx<IDBValidKey[]>(this.db, "readonly", (s) => s.getAllKeys());
    const own = this.id(prefix);
    return keys
      .filter((k): k is string => typeof k === "string" && k.startsWith(own))
      .map((k) => k.slice(this.owner.length + 1));
  }
}

/** The message the BSC wallet signs to unlock the vault. Fixed, so it reproduces the key. */
export function vaultUnlockMessage(owner: Address): string {
  return [
    "Unlock Underpass on this device.",
    "",
    "This signature encrypts your one-time keys and transfer records locally.",
    "It costs nothing and sends no transaction.",
    "",
    `Wallet: ${owner}`,
  ].join("\n");
}
