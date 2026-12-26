import { IDBFactory } from "fake-indexeddb";
import type { Address, Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { beforeEach, describe, expect, it } from "vitest";
import {
  ensureDeviceVault,
  exportDeviceVault,
  isDeviceBackup,
  moveVault,
  openDeviceVault,
  restoreDeviceBackup,
} from "./device-vault";
import { unwrapBackup, Vault, vaultUnlockMessage, wrapBackup } from "./vault";

/** A fresh, empty IndexedDB per test: the same as a new browser profile. */
beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
});

async function walletVault(): Promise<Vault> {
  const a = privateKeyToAccount(generatePrivateKey());
  const sig = await a.signMessage({ message: vaultUnlockMessage(a.address) });
  return Vault.open(a.address as Address, sig as Hex);
}

/** A transfer's records, as the flows store them. */
async function fill(v: Vault, id: string, updatedAt = 1): Promise<void> {
  await v.put(`transfer/${id}`, { id, updatedAt });
  await v.put(`otk/${id}`, { key: `key-${id}` });
  await v.put(`pool/in/${id}`, { notes: 1 });
}

describe("the vault without a BNB wallet", () => {
  it("does not exist until it is needed, then opens the same on every visit", async () => {
    expect(await openDeviceVault()).toBeNull();
    const v = await ensureDeviceVault();
    await fill(v, "a");
    const again = await openDeviceVault();
    expect(again?.owner).toBe(v.owner);
    expect(await again?.get("otk/a")).toEqual({ key: "key-a" });
  });

  it("two tabs making it at once end up with one vault", async () => {
    const [a, b] = await Promise.all([ensureDeviceVault(), ensureDeviceVault()]);
    expect(a.owner).toBe(b.owner);
    await a.put("transfer/x", { id: "x" });
    expect(await b.get("transfer/x")).toEqual({ id: "x" });
  });

  it("moves whole transfers into a wallet's vault, leaving no copy to run twice", async () => {
    const own = await ensureDeviceVault();
    await fill(own, "a");
    await fill(own, "b");
    const wallet = await walletVault();
    expect(await moveVault(own, wallet)).toBe(2);
    expect(await own.list("")).toEqual([]);
    expect((await wallet.list("")).sort()).toEqual([
      "otk/a",
      "otk/b",
      "pool/in/a",
      "pool/in/b",
      "transfer/a",
      "transfer/b",
    ]);
    expect(await wallet.get("otk/b")).toEqual({ key: "key-b" });
  });

  it("keeps the wallet vault's own copy when both have a record", async () => {
    const own = await ensureDeviceVault();
    const wallet = await walletVault();
    await fill(own, "a", 1);
    await wallet.put("transfer/a", { id: "a", updatedAt: 9 });
    await moveVault(own, wallet);
    expect(await wallet.get("transfer/a")).toEqual({ id: "a", updatedAt: 9 });
    expect(await own.list("")).toEqual([]);
  });

  it("restores a passphrase backup in another browser, with or without a wallet", async () => {
    const own = await ensureDeviceVault();
    await fill(own, "a");
    const file = await wrapBackup(await exportDeviceVault(own), "long enough");
    // The secret is only inside the sealed part.
    expect(JSON.stringify(file)).not.toContain("deviceSecret");

    for (const open of [ensureDeviceVault, walletVault]) {
      globalThis.indexedDB = new IDBFactory();
      const into = await open();
      const plain = await unwrapBackup(file, "long enough");
      if (!isDeviceBackup(plain)) throw new Error("not a device backup");
      expect(await restoreDeviceBackup(into, plain)).toBeGreaterThan(0);
      expect(await into.get("otk/a")).toEqual({ key: "key-a" });
      expect(await into.get("transfer/a")).toEqual({ id: "a", updatedAt: 1 });
    }
  });
});
