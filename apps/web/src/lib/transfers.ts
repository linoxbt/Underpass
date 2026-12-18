import type { Transfer } from "@underpass/core";
import type { OneTimeKey } from "./keys";
import type { Vault } from "./vault";

/** Transfer records and their one-time keys live only in the encrypted vault. */
export async function saveTransfer(vault: Vault, t: Transfer): Promise<void> {
  await vault.put(`transfer/${t.id}`, t);
}

export async function loadTransfers(vault: Vault): Promise<Transfer[]> {
  const names = await vault.list("transfer/");
  const all = await Promise.all(names.map((n) => vault.get<Transfer>(n)));
  return all.filter((t): t is Transfer => Boolean(t)).sort((a, b) => b.createdAt - a.createdAt);
}

export async function loadTransfer(vault: Vault, id: string): Promise<Transfer | undefined> {
  return vault.get<Transfer>(`transfer/${id}`);
}

export async function saveOneTimeKey(vault: Vault, id: string, key: OneTimeKey): Promise<void> {
  await vault.put(`otk/${id}`, key);
}

export async function loadOneTimeKey(vault: Vault, id: string): Promise<OneTimeKey | undefined> {
  return vault.get<OneTimeKey>(`otk/${id}`);
}

/** Removes a transfer that never sent anything (a declined deposit), with its records. */
export async function discardTransfer(vault: Vault, id: string): Promise<void> {
  await vault.delete(`transfer/${id}`);
  await vault.delete(`deposit/${id}`);
}
