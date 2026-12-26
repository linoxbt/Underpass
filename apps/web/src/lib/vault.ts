import {
  bytesToHex,
  concat,
  hexToBytes,
  isHex,
  keccak256,
  toHex,
  type Address,
  type Hex,
} from "viem";
import { fromJson, toJson } from "./serialize";

const DB_NAME = "underpass";
const STORE = "vault";
/** Bumped from v1 when key derivation started normalising the signature (Dec 18). */
const KDF_SALT = "underpass/vault/v2";
/** A fixed record whose only job is to prove the key is the one that wrote this vault. */
const CHECK_NAME = "meta/check";
const CHECK_VALUE = "underpass-vault-check";
export const BACKUP_FORMAT = "underpass-vault-backup";

const enc = new TextEncoder();
const dec = new TextDecoder();
/** secp256k1 group order, for folding a high-s signature onto its low-s twin. */
const SECP256K1_N = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;

/**
 * The secret the vault key is derived from. A 65-byte ECDSA signature is reduced to r and
 * low-s, so the same wallet key gives the same vault key whether a wallet encodes v as 27/28
 * or 0/1 and whether it returns high-s or low-s. EIP-2098 compact signatures (64 bytes) get
 * the same treatment. Anything else (a smart-contract wallet's EIP-1271 blob) is used as is;
 * the check record then catches a wallet whose signature changes between visits.
 */
export function vaultSecret(signature: Hex): Uint8Array<ArrayBuffer> {
  const raw = hexToBytes(signature);
  if (raw.length !== 65 && raw.length !== 64) return new Uint8Array(raw);
  const r = raw.slice(0, 32);
  let s = BigInt(bytesToHex(raw.slice(32, 64)));
  if (raw.length === 64) s &= (1n << 255n) - 1n; // drop the yParity bit
  if (s > SECP256K1_N / 2n) s = SECP256K1_N - s;
  const out = new Uint8Array(64);
  out.set(r, 0);
  out.set(hexToBytes(`0x${s.toString(16).padStart(64, "0")}`), 32);
  return out;
}

/** Thrown when this wallet's signature does not open the vault it created on this device. */
export class VaultKeyMismatchError extends Error {
  constructor() {
    super(
      "This wallet's signature doesn't open the vault it created in this browser. " +
        "Some smart-contract and MPC wallets sign differently each time; Underpass needs a " +
        "wallet that gives the same signature for the same message.",
    );
    this.name = "VaultKeyMismatchError";
  }
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => {
      const db = req.result;
      // Another tab upgrading the schema must not be blocked by this one.
      db.onversionchange = () => db.close();
      resolve(db);
    };
    req.onerror = () => reject(req.error ?? new Error("IndexedDB open failed"));
    req.onblocked = () => reject(new Error("IndexedDB is blocked by another Underpass tab"));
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

/**
 * How many transfers `owner` has on this device, read without unlocking. Record names are
 * stored in the clear (only contents are sealed), so this reveals nothing the disk doesn't;
 * it lets a locked page say "1 transfer on this device" instead of looking empty.
 */
export async function storedTransferCount(owner: Address): Promise<number> {
  const db = await openDb();
  try {
    const keys = await tx<IDBValidKey[]>(db, "readonly", (st) => st.getAllKeys());
    const prefix = `${owner.toLowerCase()}:transfer/`;
    return keys.filter((k) => typeof k === "string" && k.startsWith(prefix)).length;
  } finally {
    db.close();
  }
}

/** Whether this browser holds a vault for `owner`, read without unlocking it. */
export async function vaultExists(owner: Address): Promise<boolean> {
  const db = await openDb();
  try {
    const keys = await tx<IDBValidKey[]>(db, "readonly", (st) => st.getAllKeys());
    const prefix = `${owner.toLowerCase()}:`;
    return keys.some((k) => typeof k === "string" && k.startsWith(prefix));
  } finally {
    db.close();
  }
}

/**
 * Whether two signatures of the same message give the same vault key. Both s forms of an
 * ECDSA signature count as the same; anything else means the wallet signs differently each
 * time, and a key made from it could not be made again on the next visit.
 */
export function signaturesMatch(a: Hex, b: Hex): boolean {
  const x = vaultSecret(a);
  const y = vaultSecret(b);
  return x.length === y.length && x.every((v, i) => v === y[i]);
}

/** Thrown when a wallet gives two different signatures for the same message. */
export class UnstableSignatureError extends Error {
  constructor() {
    super(
      "Your wallet gave two different signatures for the same message. Underpass makes your " +
        "keys from that signature, so on your next visit it could not open your funds. Use a " +
        "wallet that signs the same way every time (most browser and hardware wallets do).",
    );
    this.name = "UnstableSignatureError";
  }
}

type Sealed = { iv: Uint8Array<ArrayBuffer>; data: ArrayBuffer };

/**
 * An export of one owner's records. They stay sealed: reading them needs the same wallet.
 * Version 2 names the wallet only by a hash ({@link backupOwnerTag}), so the file alone doesn't
 * say whose it is. Version 1 files, which named the owner, still restore.
 */
export type VaultBackup = {
  format: typeof BACKUP_FORMAT;
  /** 3: record names are sealed as well as their contents. */
  version: 1 | 2 | 3;
  owner?: Address;
  ownerTag?: Hex;
  /** Random per backup, so the tag can't be checked against a list of known wallets. */
  ownerSalt?: Hex;
  createdAt: number;
  records: { name: string; iv: Hex; data: Hex }[];
};

/**
 * A backup's wallet, as a hash: enough to refuse another wallet's file, not to name the
 * wallet. Salted per backup, so nobody holding the file can test it against known addresses.
 * Backups made before the salt carry the unsalted tag, which is still accepted.
 */
export function backupOwnerTag(owner: Address, salt?: Hex): Hex {
  const who = toHex(`underpass:${owner.toLowerCase()}`);
  return keccak256(salt ? concat([salt, who]) : who);
}

/**
 * A backup of a vault no wallet opens (see device-vault.ts): it carries the secret that opens
 * it, so it is only ever written wrapped under a passphrase.
 */
export type DeviceBackup = { deviceSecret: Hex; backup: VaultBackup };

/** A backup wrapped under a passphrase: the whole file is sealed a second time. */
export type WrappedBackup = {
  format: typeof BACKUP_FORMAT;
  version: 2;
  wrapped: { salt: Hex; iv: Hex; data: Hex };
};

const WRAP_ITERATIONS = 600_000;

async function passphraseKey(passphrase: string, salt: Uint8Array<ArrayBuffer>) {
  const base = await crypto.subtle.importKey("raw", enc.encode(passphrase), "PBKDF2", false, [
    "deriveKey",
  ]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: WRAP_ITERATIONS, hash: "SHA-256" },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

/**
 * Seals a backup under a passphrase, so the file is useless without it even to someone who
 * also gets the wallet's unlock signature.
 */
export async function wrapBackup(
  backup: VaultBackup | DeviceBackup,
  passphrase: string,
): Promise<WrappedBackup> {
  if (passphrase.length < 8) throw new Error("Use a passphrase of at least 8 characters.");
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    await passphraseKey(passphrase, salt),
    enc.encode(JSON.stringify(backup)),
  );
  return {
    format: BACKUP_FORMAT,
    version: 2,
    wrapped: { salt: bytesToHex(salt), iv: bytesToHex(iv), data: bytesToHex(new Uint8Array(data)) },
  };
}

/** Whether a backup file is wrapped under a passphrase. */
export function isWrappedBackup(input: unknown): input is WrappedBackup {
  return (
    !!input &&
    typeof input === "object" &&
    (input as Partial<WrappedBackup>).format === BACKUP_FORMAT &&
    typeof (input as Partial<WrappedBackup>).wrapped === "object"
  );
}

/** Opens a passphrase-wrapped backup; a wrong passphrase is reported as such. */
export async function unwrapBackup(input: WrappedBackup, passphrase: string): Promise<unknown> {
  const w = input.wrapped;
  if (
    !isHex(w.salt, { strict: true }) ||
    !isHex(w.iv, { strict: true }) ||
    !isHex(w.data, { strict: true })
  ) {
    throw new Error("Not an Underpass vault backup: a wrapped field is malformed.");
  }
  try {
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: new Uint8Array(hexToBytes(w.iv)) },
      await passphraseKey(passphrase, new Uint8Array(hexToBytes(w.salt))),
      new Uint8Array(hexToBytes(w.data)),
    );
    return JSON.parse(dec.decode(plain)) as unknown;
  } catch {
    throw new Error("Wrong passphrase for this backup.");
  }
}

/**
 * What a restore did: records added, records already here and kept, and transfers replaced
 * because the backup's copy had moved further (a newer `updatedAt`).
 */
export type RestoreResult = { added: number; kept: number; updated: number };

/**
 * Encrypted key-value store in IndexedDB. The AES-GCM key comes from a wallet signature
 * through HKDF and never leaves memory, so stored one-time keys, pool account exports and
 * transfer records can't be read without the wallet signing again. Each record's name and
 * owner are bound in as associated data, so a sealed record can't be moved to another name.
 */
export class Vault {
  private constructor(
    private readonly db: IDBDatabase,
    private readonly key: CryptoKey,
    readonly owner: Address,
  ) {}

  static async open(owner: Address, signature: Hex): Promise<Vault> {
    const ikm = await crypto.subtle.importKey("raw", vaultSecret(signature), "HKDF", false, [
      "deriveKey",
    ]);
    const key = await crypto.subtle.deriveKey(
      {
        name: "HKDF",
        hash: "SHA-256",
        salt: enc.encode(KDF_SALT),
        info: enc.encode(owner.toLowerCase()),
      },
      ikm,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"],
    );
    const vault = new Vault(await openDb(), key, owner);
    await vault.verifyKey();
    return vault;
  }

  /**
   * Proves the key matches what is stored before anything reads or writes. A first open
   * writes the check record; a later open with a different key fails here, loudly, instead of
   * showing an empty activity list or overwriting records it can't read.
   */
  private async verifyKey(): Promise<void> {
    const check = await this.getSealed(CHECK_NAME);
    if (check) {
      if ((await this.tryOpen(CHECK_NAME, check)) !== CHECK_VALUE)
        throw new VaultKeyMismatchError();
      return;
    }
    // No check record: a new vault, or one written before the check existed.
    const existing = await this.list("");
    const first = existing[0];
    if (first !== undefined) {
      const sealed = await this.getSealed(first);
      if (sealed && (await this.tryOpen(first, sealed)) === undefined) {
        throw new VaultKeyMismatchError();
      }
    }
    await this.put(CHECK_NAME, CHECK_VALUE);
  }

  private id(name: string): string {
    return `${this.owner.toLowerCase()}:${name}`;
  }

  private async seal(name: string, value: unknown): Promise<Sealed> {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const data = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv, additionalData: enc.encode(this.id(name)) },
      this.key,
      enc.encode(toJson(value)),
    );
    return { iv, data };
  }

  /** Decrypts a sealed record, or undefined if this key (or this name) doesn't fit it. */
  private async tryOpen<T>(name: string, sealed: Sealed): Promise<T | undefined> {
    try {
      const plain = await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: sealed.iv, additionalData: enc.encode(this.id(name)) },
        this.key,
        sealed.data,
      );
      return fromJson<T>(dec.decode(plain));
    } catch {
      return undefined;
    }
  }

  /** A record name for a backup file: encrypted, padded to hide its kind, as hex. */
  private async sealName(name: string): Promise<Hex> {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const raw = enc.encode(name);
    const padded = new Uint8Array(Math.ceil((raw.length + 1) / NAME_PAD) * NAME_PAD);
    padded.set(raw);
    const data = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv, additionalData: enc.encode(this.nameAad()) },
      this.key,
      padded,
    );
    return bytesToHex(concat([iv, new Uint8Array(data)]));
  }

  /** The name {@link sealName} hid, or undefined if this wallet's key doesn't open it. */
  private async openName(sealed: Hex): Promise<string | undefined> {
    const bytes = hexToBytes(sealed);
    if (bytes.length <= 12 + 16) return undefined;
    try {
      const plain = await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: bytes.slice(0, 12), additionalData: enc.encode(this.nameAad()) },
        this.key,
        bytes.slice(12),
      );
      const raw = new Uint8Array(plain);
      const end = raw.indexOf(0);
      return dec.decode(end === -1 ? raw : raw.slice(0, end));
    } catch {
      return undefined;
    }
  }

  private nameAad(): string {
    return `underpass/backup-name:${this.owner.toLowerCase()}`;
  }

  private getSealed(name: string): Promise<Sealed | undefined> {
    return tx<Sealed | undefined>(this.db, "readonly", (s) => s.get(this.id(name)));
  }

  async put(name: string, value: unknown): Promise<void> {
    const sealed = await this.seal(name, value);
    await tx(this.db, "readwrite", (s) => s.put(sealed, this.id(name)));
  }

  async get<T>(name: string): Promise<T | undefined> {
    const sealed = await this.getSealed(name);
    if (!sealed) return undefined;
    const value = await this.tryOpen<T>(name, sealed);
    if (value === undefined) throw new Error(`Vault record ${name} failed to decrypt`);
    return value;
  }

  async delete(name: string): Promise<void> {
    await tx(this.db, "readwrite", (s) => s.delete(this.id(name)));
  }

  /**
   * Moves records into another vault in this browser: they are sealed for it first, then
   * written there and removed here in one transaction, so a transfer never exists in both and
   * can't be run twice. A record the other vault already has is kept there and only removed here.
   */
  async moveTo(target: Vault, names: readonly string[]): Promise<void> {
    const moves: { from: string; to: string; sealed: Sealed | null }[] = [];
    for (const name of names) {
      const value = await this.get<unknown>(name);
      if (value === undefined) continue;
      const taken = (await target.getSealed(name)) !== undefined;
      moves.push({
        from: this.id(name),
        to: target.id(name),
        sealed: taken ? null : await target.seal(name, value),
      });
    }
    if (moves.length === 0) return;
    await new Promise<void>((resolve, reject) => {
      const t = this.db.transaction(STORE, "readwrite");
      const s = t.objectStore(STORE);
      for (const m of moves) {
        if (m.sealed) s.put(m.sealed, m.to);
        s.delete(m.from);
      }
      t.oncomplete = () => resolve();
      t.onerror = () => reject(t.error ?? new Error("IndexedDB request failed"));
      t.onabort = () => reject(t.error ?? new Error("IndexedDB request aborted"));
    });
  }

  /** Names stored under a prefix for this owner, such as every `transfer/` record. */
  async list(prefix: string): Promise<string[]> {
    const keys = await tx<IDBValidKey[]>(this.db, "readonly", (s) => s.getAllKeys());
    const own = this.id(prefix);
    return keys
      .filter((k): k is string => typeof k === "string" && k.startsWith(own))
      .map((k) => k.slice(this.owner.length + 1))
      .filter((n) => n !== CHECK_NAME);
  }

  /**
   * Every record of this owner, still encrypted, plus the check record a restore verifies.
   * Record names are sealed too: one names the wallet (`pool/<address>`), and the file must
   * not.
   */
  async exportBackup(now = Date.now()): Promise<VaultBackup> {
    const names = [CHECK_NAME, ...(await this.list(""))];
    const records: VaultBackup["records"] = [];
    for (const name of names) {
      const sealed = await this.getSealed(name);
      if (!sealed) continue;
      records.push({
        name: await this.sealName(name),
        iv: bytesToHex(sealed.iv),
        data: bytesToHex(new Uint8Array(sealed.data)),
      });
    }
    return {
      format: BACKUP_FORMAT,
      version: 3,
      ...(() => {
        const ownerSalt = bytesToHex(crypto.getRandomValues(new Uint8Array(16)));
        return { ownerSalt, ownerTag: backupOwnerTag(this.owner, ownerSalt) };
      })(),
      createdAt: now,
      records,
    };
  }

  /**
   * Adds the records of a backup that this browser lacks. Every record must decrypt under
   * this wallet's key and its own name before anything is written. Records already here are
   * kept, except a transfer the backup has a later copy of, which comes with its deposit
   * record.
   */
  async restoreBackup(input: unknown): Promise<RestoreResult> {
    const backup = parseBackup(input);
    const mine = backup.ownerTag
      ? backup.ownerTag.toLowerCase() === backupOwnerTag(this.owner, backup.ownerSalt).toLowerCase()
      : backup.owner?.toLowerCase() === this.owner.toLowerCase();
    if (!mine) throw new Error("This backup belongs to another wallet, not the connected one.");
    const checked: { name: string; sealed: Sealed; value: unknown }[] = [];
    let hasCheck = false;
    for (const r of backup.records) {
      const sealed: Sealed = {
        iv: new Uint8Array(hexToBytes(r.iv)),
        data: new Uint8Array(hexToBytes(r.data)).buffer,
      };
      // Version 3 seals each name; older backups have them in the clear.
      let name = r.name;
      if (backup.version === 3) {
        const opened = await this.openName(r.name as Hex);
        if (opened === undefined) throw new VaultKeyMismatchError();
        name = opened;
      }
      const value = await this.tryOpen(name, sealed);
      if (value === undefined) {
        throw name === CHECK_NAME
          ? new VaultKeyMismatchError()
          : new Error(`Backup record ${name} doesn't decrypt with this wallet. Nothing restored.`);
      }
      if (name === CHECK_NAME) hasCheck = true;
      else checked.push({ name, sealed, value });
    }
    if (!hasCheck) throw new Error("This backup has no check record. Nothing restored.");
    // A transfer that moved on another device: take the copy that changed last, so a backup
    // made after a step finished elsewhere brings this device up to date. Decided for every
    // transfer first, since its deposit record goes with it whatever order the backup has.
    const newer = new Set<string>();
    for (const { name, value } of checked) {
      if (!name.startsWith("transfer/")) continue;
      const here = await this.getSealed(name);
      if (!here) continue;
      const mine = await this.tryOpen<{ updatedAt?: number; facts?: unknown }>(name, here);
      const theirs = value as { updatedAt?: number; facts?: unknown } | null;
      // A later copy that lacks something signed here (a send, a withdrawal, a recovery) is
      // not taken: losing that record could send the same money twice, or forget it.
      if (
        (theirs?.updatedAt ?? 0) > (mine?.updatedAt ?? 0) &&
        !signedOnlyHere(mine?.facts, theirs?.facts)
      ) {
        newer.add(name.slice("transfer/".length));
      }
    }
    let added = 0;
    let kept = 0;
    let updated = 0;
    for (const { name, sealed, value } of checked) {
      const here = await this.getSealed(name);
      if (here) {
        const take =
          (name.startsWith("transfer/") && newer.has(name.slice("transfer/".length))) ||
          (name.startsWith("deposit/") &&
            newer.has(name.slice("deposit/".length)) &&
            // The deposit record of a newer transfer comes with it: a local one may be from
            // before the deposit was signed elsewhere. One that holds a signed deposit the
            // backup's lacks is kept, so a send is never forgotten.
            !(await this.depositSentOnlyHere(name, here, value)));
        if (take) {
          await tx(this.db, "readwrite", (s) => s.put(sealed, this.id(name)));
          updated++;
          continue;
        }
        kept++;
        continue;
      }
      await tx(this.db, "readwrite", (s) => s.put(sealed, this.id(name)));
      added++;
    }
    return { added, kept, updated };
  }

  /** Whether this device's deposit record names a sent deposit that the backup's doesn't. */
  private async depositSentOnlyHere(name: string, here: Sealed, theirs: unknown): Promise<boolean> {
    const mine = await this.tryOpen<{ txHash?: string }>(name, here);
    return Boolean(mine?.txHash) && !(theirs as { txHash?: string } | null)?.txHash;
  }
}

/** Name lengths in a backup are padded to a multiple of this, so a name's kind doesn't show. */
const NAME_PAD = 64;

/** Facts that record something signed or sent; a copy holding one is never replaced by one without. */
const SIGNED_FACTS = [
  "forwardTx",
  "forwardRawTx",
  "withdrawTx",
  "sweepTx",
  "sweepRawTx",
  "depositTx",
  "payoutDepositAddress",
  "payoutIntentHash",
  "exitTx",
  "exitStartedAt",
  "ragequitTx",
  "ragequitStartedAt",
  "splitRestTx",
  "splitRestStartedAt",
] as const;

/** Whether `here` records a signed step that `theirs` lacks. */
export function signedOnlyHere(here: unknown, theirs: unknown): boolean {
  const a = (here ?? {}) as Record<string, unknown>;
  const b = (theirs ?? {}) as Record<string, unknown>;
  if (SIGNED_FACTS.some((k) => a[k] !== undefined && b[k] === undefined)) return true;
  // A group's payments and its leftover's return: each signed intent counts.
  type Paid = { depositAddress?: string; intentHash?: string } | undefined;
  const signed = (p: Paid) => Boolean(p?.intentHash ?? p?.depositAddress);
  const mineGroup = (a.group ?? []) as Paid[];
  const theirGroup = (b.group ?? []) as Paid[];
  if (mineGroup.some((p, i) => signed(p) && !signed(theirGroup[i]))) return true;
  return signed(a.groupRest as Paid) && !signed(b.groupRest as Paid);
}

function parseBackup(input: unknown): VaultBackup {
  const fail = (why: string): never => {
    throw new Error(`Not an Underpass vault backup: ${why}.`);
  };
  if (!input || typeof input !== "object") return fail("not a JSON object");
  const b = input as Partial<VaultBackup>;
  if (b.format !== BACKUP_FORMAT) fail("wrong format");
  if (b.version !== 1 && b.version !== 2 && b.version !== 3) {
    fail(`unsupported version ${String(b.version)}`);
  }
  if (b.version === 1 && (typeof b.owner !== "string" || !/^0x[0-9a-fA-F]{40}$/.test(b.owner))) {
    fail("bad owner");
  }
  if (b.version !== 1 && !isHex(b.ownerTag, { strict: true })) fail("bad owner tag");
  if (b.ownerSalt !== undefined && !isHex(b.ownerSalt, { strict: true })) fail("bad owner salt");
  if (!Array.isArray(b.records)) return fail("no records");
  for (const r of b.records as unknown[]) {
    const rec = r as Partial<VaultBackup["records"][number]> | null;
    if (
      !rec ||
      typeof rec.name !== "string" ||
      rec.name.length === 0 ||
      (b.version === 3 && !isHex(rec.name, { strict: true })) ||
      !isHex(rec.iv, { strict: true }) ||
      hexToBytes(rec.iv).length !== 12 ||
      !isHex(rec.data, { strict: true })
    ) {
      fail("a record is malformed");
    }
  }
  return b as VaultBackup;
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
