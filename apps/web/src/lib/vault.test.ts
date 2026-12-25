import { IDBFactory } from "fake-indexeddb";
import {
  bytesToHex,
  parseSignature,
  serializeCompactSignature,
  serializeSignature,
  signatureToCompactSignature,
  type Hex,
} from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { beforeEach, describe, expect, it } from "vitest";
import {
  BACKUP_FORMAT,
  backupOwnerTag,
  isWrappedBackup,
  unwrapBackup,
  wrapBackup,
  signaturesMatch,
  Vault,
  vaultExists,
  VaultKeyMismatchError,
  vaultSecret,
  vaultUnlockMessage,
  type VaultBackup,
} from "./vault";

const N = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;

/** A fresh, empty IndexedDB per test: the same as a new browser profile. */
beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
});

async function wallet() {
  const account = privateKeyToAccount(generatePrivateKey());
  const sig = await account.signMessage({ message: vaultUnlockMessage(account.address) });
  return { owner: account.address, sig };
}

/** The same signature with v written as 0/1, as some wallets and hardware signers return it. */
function withParityV(sig: Hex): Hex {
  const v = parseInt(sig.slice(-2), 16);
  return `${sig.slice(0, -2)}${(v >= 27 ? v - 27 : v).toString(16).padStart(2, "0")}` as Hex;
}

/** Raw access to the store, as someone reading the browser profile from disk would have. */
function rawStore<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    const open = indexedDB.open("underpass", 1);
    open.onsuccess = () => {
      const req = run(open.result.transaction("vault", mode).objectStore("vault"));
      req.onsuccess = () => {
        open.result.close();
        resolve(req.result);
      };
      req.onerror = () => reject(req.error ?? new Error("raw request failed"));
    };
    open.onerror = () => reject(open.error ?? new Error("raw open failed"));
  });
}

describe("vaultSecret", () => {
  it("gives the same secret for v = 27/28 and v = 0/1", async () => {
    const { sig } = await wallet();
    const parityV = withParityV(sig);
    expect(sig.slice(-2)).toMatch(/^1[bc]$/); // 27 or 28
    expect(parityV.slice(-2)).toMatch(/^0[01]$/);
    expect(vaultSecret(sig)).toEqual(vaultSecret(parityV));
  });

  it("folds a high-s signature onto its low-s twin", async () => {
    const { sig } = await wallet();
    const p = parseSignature(sig);
    const high = serializeSignature({
      r: p.r,
      s: `0x${(N - BigInt(p.s)).toString(16).padStart(64, "0")}`,
      yParity: 1 - (p.yParity ?? 0),
    });
    expect(high).not.toBe(sig);
    expect(vaultSecret(high)).toEqual(vaultSecret(sig));
  });

  it("gives an EIP-2098 compact signature the same secret as the full one", async () => {
    const { sig } = await wallet();
    const compact = serializeCompactSignature(signatureToCompactSignature(parseSignature(sig)));
    expect(compact.length).toBe(2 + 128);
    expect(vaultSecret(compact)).toEqual(vaultSecret(sig));
  });

  it("uses any other signature (EIP-1271 and the like) as is", () => {
    const blob: Hex = `0x${"ab".repeat(97)}`;
    expect(vaultSecret(blob)).toEqual(new Uint8Array(97).fill(0xab));
  });
});

describe("signaturesMatch and vaultExists", () => {
  it("treats a repeat signature, and its other s form, as the same", async () => {
    const { sig } = await wallet();
    expect(signaturesMatch(sig, sig)).toBe(true);
    const p = parseSignature(sig);
    const flipped = serializeSignature({
      r: p.r,
      s: `0x${(N - BigInt(p.s)).toString(16).padStart(64, "0")}`,
      yParity: p.yParity === 0 ? 1 : 0,
    });
    expect(signaturesMatch(sig, flipped)).toBe(true);
  });

  it("tells two different signatures apart", async () => {
    const a = await wallet();
    const b = await wallet();
    expect(signaturesMatch(a.sig, b.sig)).toBe(false);
  });

  it("knows whether this browser has a vault for an owner without unlocking it", async () => {
    const { owner, sig } = await wallet();
    expect(await vaultExists(owner)).toBe(false);
    await Vault.open(owner, sig);
    expect(await vaultExists(owner)).toBe(true);
    const other = await wallet();
    expect(await vaultExists(other.owner)).toBe(false);
  });
});

describe("Vault", () => {
  it("round-trips values, bigints included", async () => {
    const { owner, sig } = await wallet();
    const v = await Vault.open(owner, sig);
    await v.put("transfer/a", { amount: 123n, nested: { ok: true } });
    expect(await v.get("transfer/a")).toEqual({ amount: 123n, nested: { ok: true } });
    expect(await v.get("transfer/missing")).toBeUndefined();
  });

  it("keeps records across a reload (a second open with the same signature)", async () => {
    const { owner, sig } = await wallet();
    const first = await Vault.open(owner, sig);
    await first.put("otk/t1", { address: owner, privateKey: "0x01" });
    const second = await Vault.open(owner, sig);
    expect(await second.get("otk/t1")).toEqual({ address: owner, privateKey: "0x01" });
  });

  it("opens after a reload even if the wallet now encodes v differently", async () => {
    const { owner, sig } = await wallet();
    await (await Vault.open(owner, sig)).put("transfer/x", 1);
    expect(await (await Vault.open(owner, withParityV(sig))).get("transfer/x")).toBe(1);
  });

  it("refuses to open with a different signature for the same owner", async () => {
    const { owner, sig } = await wallet();
    await (await Vault.open(owner, sig)).put("transfer/x", 1);
    const other = await privateKeyToAccount(generatePrivateKey()).signMessage({ message: "x" });
    await expect(Vault.open(owner, other)).rejects.toBeInstanceOf(VaultKeyMismatchError);
  });

  it("checks the key on a vault written before the check record existed", async () => {
    const { owner, sig } = await wallet();
    const v = await Vault.open(owner, sig);
    await v.put("transfer/old", "legacy");
    await v.delete("meta/check");
    const other = await privateKeyToAccount(generatePrivateKey()).signMessage({ message: "x" });
    await expect(Vault.open(owner, other)).rejects.toBeInstanceOf(VaultKeyMismatchError);
    // The right key still opens it, and writes the check record for next time.
    expect(await (await Vault.open(owner, sig)).get("transfer/old")).toBe("legacy");
    await expect(Vault.open(owner, other)).rejects.toBeInstanceOf(VaultKeyMismatchError);
  });

  it("stores nothing in plaintext", async () => {
    const { owner, sig } = await wallet();
    const v = await Vault.open(owner, sig);
    await v.put("otk/t1", { privateKey: "0xdeadbeefcafe" });
    const raw = await rawStore<{ iv: Uint8Array; data: ArrayBuffer }>("readonly", (s) =>
      s.get(`${owner.toLowerCase()}:otk/t1`),
    );
    const text = new TextDecoder("latin1").decode(new Uint8Array(raw.data));
    expect(text).not.toContain("deadbeefcafe");
    expect(text).not.toContain("privateKey");
  });

  it("binds each record to its name: a record moved to another name won't decrypt", async () => {
    const { owner, sig } = await wallet();
    const v = await Vault.open(owner, sig);
    await v.put("transfer/a", "a");
    const id = (n: string) => `${owner.toLowerCase()}:${n}`;
    const sealed = await rawStore<unknown>("readonly", (s) => s.get(id("transfer/a")));
    await rawStore("readwrite", (s) => s.put(sealed, id("transfer/b")));
    await expect(v.get("transfer/b")).rejects.toThrow(/failed to decrypt/);
  });

  it("keeps owners apart and hides the check record from listings", async () => {
    const a = await wallet();
    const b = await wallet();
    const va = await Vault.open(a.owner, a.sig);
    const vb = await Vault.open(b.owner, b.sig);
    await va.put("transfer/1", 1);
    await va.put("transfer/2", 2);
    await vb.put("transfer/3", 3);
    expect((await va.list("transfer/")).sort()).toEqual(["transfer/1", "transfer/2"]);
    expect(await vb.list("")).toEqual(["transfer/3"]);
  });
});

/**
 * A backup in the format of versions 1 and 2, whose record names were in the clear, built
 * from the raw store as those versions wrote it.
 */
async function legacyBackup(owner: string, version: 1 | 2): Promise<unknown> {
  const prefix = `${owner.toLowerCase()}:`;
  const keys = await rawStore("readonly", (st) => st.getAllKeys());
  const records = [];
  for (const k of keys) {
    if (typeof k !== "string" || !k.startsWith(prefix)) continue;
    const sealed = await rawStore<{ iv: Uint8Array; data: ArrayBuffer }>("readonly", (st) =>
      st.get(k),
    );
    records.push({
      name: k.slice(prefix.length),
      iv: bytesToHex(sealed.iv),
      data: bytesToHex(new Uint8Array(sealed.data)),
    });
  }
  const ownerSalt = bytesToHex(crypto.getRandomValues(new Uint8Array(16)));
  return version === 1
    ? { format: BACKUP_FORMAT, version, owner, createdAt: 1, records }
    : {
        format: BACKUP_FORMAT,
        version,
        ownerSalt,
        ownerTag: backupOwnerTag(owner as Hex, ownerSalt),
        createdAt: 1,
        records,
      };
}

describe("backup and restore", () => {
  it("restores every record into a browser whose site data was cleared", async () => {
    const { owner, sig } = await wallet();
    const v = await Vault.open(owner, sig);
    await v.put("transfer/t1", { step: "holding", amount: 5n });
    await v.put("otk/t1", { privateKey: "0x02" });
    // The pool account's record is named after the wallet, as the app names it.
    await v.put(`pool/${owner.toLowerCase()}`, { notes: [] });
    const backup = await v.exportBackup(1_700_000_000_000);
    expect(backup.format).toBe(BACKUP_FORMAT);
    expect(backup.version).toBe(3);
    expect(backup.records).toHaveLength(4);
    // The backup itself holds only ciphertext, names included, and doesn't name the wallet.
    const text = JSON.stringify(backup);
    expect(text).not.toContain("holding");
    expect(text).not.toMatch(/transfer\/|otk\/|pool\/|meta\/check/);
    expect(text.toLowerCase()).not.toContain(owner.slice(2).toLowerCase());
    // Every sealed name is the same length, so a name's kind doesn't show either.
    expect(new Set(backup.records.map((r) => r.name.length)).size).toBe(1);

    globalThis.indexedDB = new IDBFactory(); // site data cleared
    const fresh = await Vault.open(owner, sig);
    expect(await fresh.list("")).toEqual([]);
    const json = JSON.parse(JSON.stringify(backup)) as unknown; // as read back from the file
    expect(await fresh.restoreBackup(json)).toEqual({ added: 3, kept: 0, updated: 0 });
    expect(await fresh.get("transfer/t1")).toEqual({ step: "holding", amount: 5n });
    expect(await fresh.get("otk/t1")).toEqual({ privateKey: "0x02" });
    expect(await fresh.get(`pool/${owner.toLowerCase()}`)).toEqual({ notes: [] });
    // A second restore keeps what is already here.
    expect(await fresh.restoreBackup(json)).toEqual({ added: 0, kept: 3, updated: 0 });
  });

  it("brings a transfer up to date from a backup made after it moved on elsewhere", async () => {
    const { owner, sig } = await wallet();
    const phone = await Vault.open(owner, sig);
    await phone.put("transfer/t1", { id: "t1", step: "waiting", updatedAt: 1 });
    const old = await phone.exportBackup();
    await phone.put("transfer/t1", { id: "t1", step: "done", updatedAt: 2 });
    const newer = await phone.exportBackup();
    globalThis.indexedDB = new IDBFactory();
    const pc = await Vault.open(owner, sig);
    expect(await pc.restoreBackup(old)).toEqual({ added: 1, kept: 0, updated: 0 });
    expect(await pc.restoreBackup(newer)).toEqual({ added: 0, kept: 0, updated: 1 });
    expect(await pc.get("transfer/t1")).toMatchObject({ step: "done" });
    // An older backup never rolls a transfer back.
    expect(await pc.restoreBackup(old)).toEqual({ added: 0, kept: 1, updated: 0 });
    expect(await pc.get("transfer/t1")).toMatchObject({ step: "done" });
  });

  it("takes a newer transfer's deposit record with it", async () => {
    const { owner, sig } = await wallet();
    const phone = await Vault.open(owner, sig);
    // The deposit record sorts before the transfer, as in a real backup.
    await phone.put("deposit/t1", { tx: "0xdeposit" });
    await phone.put("transfer/t1", { id: "t1", step: "received", updatedAt: 1 });
    const old = await phone.exportBackup();
    await phone.put("deposit/t1", { tx: "0xdeposit", txHash: "0xsent" });
    await phone.put("transfer/t1", { id: "t1", step: "depositing", updatedAt: 2 });
    const newer = await phone.exportBackup();
    globalThis.indexedDB = new IDBFactory();
    const pc = await Vault.open(owner, sig);
    await pc.restoreBackup(old);
    expect(await pc.restoreBackup(newer)).toEqual({ added: 0, kept: 0, updated: 2 });
    expect(await pc.get("deposit/t1")).toEqual({ tx: "0xdeposit", txHash: "0xsent" });
    // A deposit signed only on this device is never replaced by a record without it.
    await pc.put("transfer/t1", { id: "t1", step: "depositing", updatedAt: 0 });
    await pc.put("deposit/t1", { tx: "0xdeposit", txHash: "0xmine" });
    await pc.restoreBackup(old);
    expect(await pc.get("deposit/t1")).toEqual({ tx: "0xdeposit", txHash: "0xmine" });
    expect(await pc.get("transfer/t1")).toMatchObject({ step: "received" });
  });

  it("still restores version 1 and 2 backups, whose names were in the clear", async () => {
    const { owner, sig } = await wallet();
    const v = await Vault.open(owner, sig);
    await v.put("transfer/t1", 1);
    const one = await legacyBackup(owner, 1);
    const two = await legacyBackup(owner, 2);
    for (const legacy of [one, two]) {
      globalThis.indexedDB = new IDBFactory();
      const fresh = await Vault.open(owner, sig);
      expect(await fresh.restoreBackup(legacy)).toEqual({ added: 1, kept: 0, updated: 0 });
      expect(await fresh.get("transfer/t1")).toBe(1);
    }
  });

  it("refuses a version 3 backup whose sealed name was changed", async () => {
    const { owner, sig } = await wallet();
    const v = await Vault.open(owner, sig);
    await v.put("transfer/t1", 1);
    const backup = await v.exportBackup();
    const bad: VaultBackup = {
      ...backup,
      records: backup.records.map((r, i) =>
        i === 1
          ? { ...r, name: `${r.name.slice(0, -2)}${r.name.endsWith("00") ? "01" : "00"}` }
          : r,
      ),
    };
    globalThis.indexedDB = new IDBFactory();
    const fresh = await Vault.open(owner, sig);
    await expect(fresh.restoreBackup(bad)).rejects.toBeInstanceOf(VaultKeyMismatchError);
    expect(await fresh.list("")).toEqual([]);
  });

  it("never replaces a copy holding a signed step with a later one that lacks it", async () => {
    const { owner, sig } = await wallet();
    const phone = await Vault.open(owner, sig);
    await phone.put("transfer/t1", { id: "t1", step: "swapping", updatedAt: 5, facts: {} });
    await phone.put("transfer/t2", {
      id: "t2",
      step: "paying_group",
      updatedAt: 5,
      facts: { group: [{ status: "pending" }] },
    });
    const later = await phone.exportBackup();
    globalThis.indexedDB = new IDBFactory();
    const pc = await Vault.open(owner, sig);
    // This device signed the forward and a group payment, in copies saved earlier.
    await pc.put("transfer/t1", {
      id: "t1",
      step: "swapping",
      updatedAt: 1,
      facts: { forwardTx: "0xsigned" },
    });
    await pc.put("transfer/t2", {
      id: "t2",
      step: "paying_group",
      updatedAt: 1,
      facts: { group: [{ status: "sent", depositAddress: "d", intentHash: "h" }] },
    });
    expect(await pc.restoreBackup(later)).toEqual({ added: 0, kept: 2, updated: 0 });
    expect(await pc.get("transfer/t1")).toMatchObject({ facts: { forwardTx: "0xsigned" } });
    expect(await pc.get("transfer/t2")).toMatchObject({
      facts: { group: [{ intentHash: "h" }] },
    });
  });

  it("wraps a backup under a passphrase and refuses a wrong one", async () => {
    const { owner, sig } = await wallet();
    const v = await Vault.open(owner, sig);
    await v.put("transfer/t1", 1);
    const backup = await v.exportBackup();
    await expect(wrapBackup(backup, "short")).rejects.toThrow(/8 characters/);
    const wrapped = JSON.parse(
      JSON.stringify(await wrapBackup(backup, "correct horse battery")),
    ) as unknown;
    expect(isWrappedBackup(wrapped)).toBe(true);
    expect(isWrappedBackup(backup)).toBe(false);
    if (!isWrappedBackup(wrapped)) throw new Error("unreachable");
    await expect(unwrapBackup(wrapped, "wrong passphrase")).rejects.toThrow(/Wrong passphrase/);
    globalThis.indexedDB = new IDBFactory();
    const fresh = await Vault.open(owner, sig);
    const opened = await unwrapBackup(wrapped, "correct horse battery");
    expect(await fresh.restoreBackup(opened)).toEqual({ added: 1, kept: 0, updated: 0 });
  });

  it("keeps the local copy of a record over the backup's", async () => {
    const { owner, sig } = await wallet();
    const v = await Vault.open(owner, sig);
    await v.put("transfer/t1", "old");
    const backup = await v.exportBackup();
    await v.put("transfer/t1", "new");
    expect(await v.restoreBackup(backup)).toEqual({ added: 0, kept: 1, updated: 0 });
    expect(await v.get("transfer/t1")).toBe("new");
  });

  it("salts the owner tag, so two backups of one wallet share no tag", async () => {
    const { owner, sig } = await wallet();
    const v = await Vault.open(owner, sig);
    const one = await v.exportBackup();
    const two = await v.exportBackup();
    expect(one.ownerTag).not.toBe(two.ownerTag);
    expect(one.ownerTag).not.toBe(backupOwnerTag(owner));
    // A backup made before the salt still restores.
    const legacy = { ...one, ownerTag: backupOwnerTag(owner) };
    delete legacy.ownerSalt;
    await expect(v.restoreBackup(legacy)).resolves.toEqual({ added: 0, kept: 0, updated: 0 });
  });

  it("refuses another wallet's backup", async () => {
    const a = await wallet();
    const b = await wallet();
    const backup = await (await Vault.open(a.owner, a.sig)).exportBackup();
    const vb = await Vault.open(b.owner, b.sig);
    await expect(vb.restoreBackup(backup)).rejects.toThrow(/belongs to/);
    // Relabelled to the other owner, it still can't be read.
    await expect(
      vb.restoreBackup({ ...backup, ownerTag: backupOwnerTag(b.owner, backup.ownerSalt) }),
    ).rejects.toBeInstanceOf(VaultKeyMismatchError);
  });

  it("writes nothing when any record is tampered with", async () => {
    const { owner, sig } = await wallet();
    const v = await Vault.open(owner, sig);
    await v.put("transfer/t1", 1);
    await v.put("transfer/t2", 2);
    const backup = await v.exportBackup();
    globalThis.indexedDB = new IDBFactory();
    const fresh = await Vault.open(owner, sig);
    // Records come out in name order after the check record: meta/check, t1, t2.
    const t2 = 2;
    const bad: VaultBackup = {
      ...backup,
      records: backup.records.map((r, i) =>
        // Always another byte: one record in 256 already ends in 00.
        i === t2
          ? { ...r, data: `${r.data.slice(0, -2)}${r.data.endsWith("00") ? "01" : "00"}` as Hex }
          : r,
      ),
    };
    await expect(fresh.restoreBackup(bad)).rejects.toThrow(/transfer\/t2/);
    expect(await fresh.list("")).toEqual([]);
  });

  it("rejects files that are not backups", async () => {
    const { owner, sig } = await wallet();
    const v = await Vault.open(owner, sig);
    await expect(v.restoreBackup(null)).rejects.toThrow(/not a JSON object/);
    await expect(v.restoreBackup({ format: "other" })).rejects.toThrow(/wrong format/);
    const good = await v.exportBackup();
    await expect(v.restoreBackup({ ...good, version: 4 })).rejects.toThrow(/version/);
    await expect(
      v.restoreBackup({ ...good, records: [{ name: "x", iv: "0x00", data: "0x00" }] }),
    ).rejects.toThrow(/malformed/);
    await expect(
      // The check record comes first.
      v.restoreBackup({ ...good, records: good.records.slice(1) }),
    ).rejects.toThrow(/no check record/);
  });
});
