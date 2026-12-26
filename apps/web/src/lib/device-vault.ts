import { bytesToHex, getAddress, hexToBytes, isHex, keccak256, type Address, type Hex } from "viem";
import { withTransferLock } from "./locks";
import { Vault, type DeviceBackup } from "./vault";

/**
 * The vault of someone who pays without a BNB wallet. Paying from shielded ZEC needs no BNB
 * signature, so there is nothing to derive a vault key from: this browser makes a random
 * secret instead. It is stored sealed under an AES-GCM key that no script can read out
 * (`extractable: false`), and the vault opens with it on every visit, asking nothing.
 *
 * Whoever can use this browser profile can use the vault, as with any wallet that keeps its
 * keys in the browser. A passphrase backup carries the secret with the records, and unlocking
 * with a BNB wallet moves everything into that wallet's vault.
 */

const DB = "underpass-device";
const STORE = "keys";
const RECORD = "vault";

type DeviceRecord = { key: CryptoKey; iv: Uint8Array<ArrayBuffer>; sealed: ArrayBuffer };

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB unavailable"));
  });
}

async function readRecord(): Promise<DeviceRecord | undefined> {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const req = db.transaction(STORE, "readonly").objectStore(STORE).get(RECORD);
      req.onsuccess = () => resolve(req.result as DeviceRecord | undefined);
      req.onerror = () => reject(req.error ?? new Error("IndexedDB request failed"));
    });
  } finally {
    db.close();
  }
}

/** Stores a record unless there is one: two tabs starting at once end up with the same vault. */
async function addRecord(rec: DeviceRecord): Promise<void> {
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      const s = tx.objectStore(STORE);
      const seen = s.getKey(RECORD);
      seen.onsuccess = () => {
        if (seen.result === undefined) s.put(rec, RECORD);
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("IndexedDB request failed"));
      tx.onabort = () => reject(tx.error ?? new Error("IndexedDB request aborted"));
    });
  } finally {
    db.close();
  }
}

async function readSecret(): Promise<Hex | null> {
  const rec = await readRecord();
  if (!rec) return null;
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: rec.iv }, rec.key, rec.sealed);
  return bytesToHex(new Uint8Array(plain));
}

/** The name the vault's records are filed under, made from its secret. */
function ownerOf(secret: Hex): Address {
  return getAddress(`0x${keccak256(secret).slice(-40)}`);
}

/** A vault opened from a 64-byte random secret, in place of a wallet's signature. */
function openWith(secret: Hex): Promise<Vault> {
  return Vault.open(ownerOf(secret), secret);
}

/** Opens this browser's own vault, or returns null when it has none. */
export async function openDeviceVault(): Promise<Vault | null> {
  const secret = await readSecret();
  if (!secret) return null;
  const v = await openWith(secret);

  return v;
}

/** Opens this browser's own vault, making it on first use. */
export async function ensureDeviceVault(): Promise<Vault> {
  const found = await openDeviceVault();
  if (found) return found;
  const secret = crypto.getRandomValues(new Uint8Array(64));
  // The vault reads its secret as a signature's r and s; keep s in the range it leaves alone.
  secret[32] = (secret[32] ?? 0) & 0x3f;
  const key = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, [
    "encrypt",
    "decrypt",
  ]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, secret);
  await addRecord({ key, iv, sealed });
  // Ask the browser not to clear this site's storage when the disk fills up. Best effort.
  void navigator.storage?.persist?.().catch(() => undefined);
  const v = await openDeviceVault();
  if (!v) throw new Error("This browser isn't storing data for this site.");
  return v;
}

/** The records of the transfer `id`: the transfer, its key, its deposit, its pool. */
const belongsTo = (name: string, id: string) => name.split("/").includes(id);

/**
 * Moves every record from one vault into another. Each transfer moves whole and under its own
 * lock, so a step that is running finishes first and none is left with half its records.
 */
export async function moveVault(from: Vault, to: Vault): Promise<number> {
  let moved = 0;
  // Again until nothing is left: a transfer can start while the others are moving.
  for (let pass = 0; pass < 5; pass++) {
    const ids = [
      ...new Set(
        [...(await from.list("transfer/")), ...(await from.list("discarded/"))].map(
          (n) => n.split("/")[1] ?? "",
        ),
      ),
    ].filter(Boolean);
    for (const id of ids) {
      await withTransferLock(id, async () => {
        const names = (await from.list("")).filter((n) => belongsTo(n, id));
        await from.moveTo(to, names);
      });
      moved++;
    }
    const rest = await from.list("");
    if (rest.length === 0) break;
    if (ids.length === 0) {
      await from.moveTo(to, rest);
      break;
    }
  }
  return moved;
}

/** This vault with its secret, for a passphrase to seal. Never written out unsealed. */
export async function exportDeviceVault(vault: Vault): Promise<DeviceBackup> {
  const deviceSecret = await readSecret();
  if (!deviceSecret) throw new Error("This browser has no vault of its own.");
  return { deviceSecret, backup: await vault.exportBackup() };
}

export function isDeviceBackup(input: unknown): input is DeviceBackup {
  const b = input as Partial<DeviceBackup> | null;
  return (
    !!b &&
    typeof b === "object" &&
    isHex(b.deviceSecret, { strict: true }) &&
    hexToBytes(b.deviceSecret).length === 64 &&
    typeof b.backup === "object"
  );
}

/**
 * Restores a device backup into `into`, whichever vault that is: the file's own vault is
 * opened with its secret, takes the records, and hands them over.
 */
export async function restoreDeviceBackup(into: Vault, file: DeviceBackup): Promise<number> {
  const own = await openWith(file.deviceSecret);
  if (own.owner.toLowerCase() === into.owner.toLowerCase()) {
    const r = await into.restoreBackup(file.backup);
    return r.added + r.updated;
  }
  await own.restoreBackup(file.backup);
  return moveVault(own, into);
}
