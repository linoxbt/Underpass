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
  return all
    .filter((t): t is Transfer => Boolean(t))
    .map(migrate)
    .sort((a, b) => b.createdAt - a.createdAt);
}

/**
 * Older records marked a private exit with facts alone and left the step at `in_pool`;
 * the step machine now has `exiting` and `withdrawn` for it.
 */
export function migrate(t: Transfer): Transfer {
  if (t.direction === "in" && t.step === "in_pool") {
    if (t.facts.exitTx || t.facts.exitedAt) return { ...t, step: "withdrawn" };
    if (t.facts.exitStartedAt) return { ...t, step: "exiting" };
  }
  return t;
}

export async function loadTransfer(vault: Vault, id: string): Promise<Transfer | undefined> {
  const t = await vault.get<Transfer>(`transfer/${id}`);
  return t && migrate(t);
}

export async function saveOneTimeKey(vault: Vault, id: string, key: OneTimeKey): Promise<void> {
  await vault.put(`otk/${id}`, key);
}

export async function loadOneTimeKey(vault: Vault, id: string): Promise<OneTimeKey | undefined> {
  return vault.get<OneTimeKey>(`otk/${id}`);
}

/**
 * Sets aside a draft the user discarded. Its prepared deposit stays: if that deposit reaches
 * the chain after all (a wallet that sent it late), the draft comes back and is picked up.
 */
export async function archiveDraft(vault: Vault, t: Transfer): Promise<void> {
  await vault.put(`discarded/${t.id}`, t);
  await vault.delete(`transfer/${t.id}`);
}

export async function loadDiscarded(vault: Vault): Promise<Transfer[]> {
  const names = await vault.list("discarded/");
  const all = await Promise.all(names.map((n) => vault.get<Transfer>(n)));
  return all.filter((t): t is Transfer => Boolean(t));
}

/** Brings a discarded draft back, written before the archived copy is removed. */
export async function restoreDiscarded(vault: Vault, t: Transfer): Promise<Transfer> {
  const back = { ...t, updatedAt: Date.now() };
  await vault.put(`transfer/${t.id}`, back);
  await vault.delete(`discarded/${t.id}`);
  return back;
}

/** Removes a transfer that never sent anything (a declined deposit), with its records. */
export async function discardTransfer(vault: Vault, id: string): Promise<void> {
  await vault.delete(`transfer/${id}`);
  await vault.delete(`deposit/${id}`);
}

/**
 * Transfers restored from a backup start paused: the browser that made the backup may still
 * be running them. The runner skips a paused transfer until the user resumes it here.
 */
export async function pauseTransfer(vault: Vault, id: string): Promise<void> {
  await vault.put(`paused/${id}`, { at: Date.now() });
}

export async function resumeTransfer(vault: Vault, id: string): Promise<void> {
  await vault.delete(`paused/${id}`);
}

export async function pausedTransfers(vault: Vault): Promise<Set<string>> {
  return new Set((await vault.list("paused/")).map((n) => n.slice("paused/".length)));
}
