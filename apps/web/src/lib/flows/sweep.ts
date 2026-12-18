import { applyEvent, needsSweep, resumeSignedSend, type Transfer } from "@underpass/core";
import { getAddress, isAddress, type Address, type Hex } from "viem";
import type { OneTimeKey } from "../keys";
import { loadOneTimeKey, saveTransfer } from "../transfers";
import type { Vault } from "../vault";
import {
  broadcast,
  checkSignedSend,
  NOT_SIGNED,
  publicClient,
  rebroadcast,
  signTransfer,
  transferGasReserve,
  waitForReceipt,
} from "./common";

export type SweepResult = { transfer: Transfer; status: "swept" | "pending" };

/**
 * Moves the BNB a refund or a ragequit left on a transfer's one-time address to an address
 * the user names. Like the forward into 1Click, the transfer is signed and saved before it is
 * broadcast, so calling this again after a reload checks on that same transfer instead of
 * signing a second one.
 */
export async function sweepOneTime(
  vault: Vault,
  t: Transfer,
  recipient?: string,
): Promise<SweepResult> {
  if (!needsSweep(t)) throw new Error("Nothing on this transfer's one-time address to recover.");
  const key = await loadOneTimeKey(vault, t.id);
  if (!key) throw new Error("The one-time key for this transfer is missing from the vault.");
  const { sweepTx, sweepRawTx, sweepRecipient } = t.facts;

  const check =
    sweepTx && sweepRawTx
      ? await checkSignedSend(key.address, sweepTx as Hex, sweepRawTx as Hex)
      : NOT_SIGNED;

  switch (resumeSignedSend(check)) {
    case "send":
      return send(vault, t, key, recipient);
    case "rebroadcast":
      if ((await rebroadcast(sweepRawTx as Hex)) === "dropped") {
        // The nonce is unused, so signing again with it is safe; only one can land.
        return send(vault, clearSweep(t), key, sweepRecipient);
      }
      return { transfer: t, status: "pending" };
    case "wait":
      return { transfer: t, status: "pending" };
    case "track":
      return finish(vault, t);
    case "replaced": {
      // An earlier signing of this sweep was mined under another hash.
      const left = await publicClient.getBalance({ address: key.address });
      if (left <= (await transferGasReserve())) return finish(vault, t);
      const cleared = clearSweep(t);
      await saveTransfer(vault, cleared);
      return { transfer: cleared, status: "pending" };
    }
    case "reverted": {
      await saveTransfer(vault, clearSweep(t));
      throw new Error("The recovery transaction reverted. Nothing moved; try again.");
    }
  }
}

async function send(
  vault: Vault,
  t: Transfer,
  key: OneTimeKey,
  recipient: string | undefined,
): Promise<SweepResult> {
  if (!recipient || !isAddress(recipient)) throw new Error("Enter a BNB Chain address.");
  const to: Address = getAddress(recipient);
  if (to.toLowerCase() === key.address.toLowerCase()) {
    throw new Error("That is the one-time address itself.");
  }
  const balance = await publicClient.getBalance({ address: key.address });
  const value = balance - (await transferGasReserve());
  if (value <= 0n) throw new Error("Nothing left on the one-time address after gas.");
  // Sign, save, then send: a reload after this point finds the bytes and the hash.
  const signed = await signTransfer(key, to, value);
  const recorded: Transfer = {
    ...t,
    facts: { ...t.facts, sweepTx: signed.hash, sweepRawTx: signed.raw, sweepRecipient: to },
    updatedAt: Date.now(),
  };
  await saveTransfer(vault, recorded);
  await broadcast(signed.raw);
  const receipt = await waitForReceipt(signed.hash).catch(() => null);
  if (receipt?.status !== "success") return { transfer: recorded, status: "pending" };
  return finish(vault, recorded);
}

/** Forgets a signed sweep but keeps the recipient, so the next attempt pays the same place. */
function clearSweep(t: Transfer): Transfer {
  const facts = { ...t.facts };
  delete facts.sweepTx;
  delete facts.sweepRawTx;
  return { ...t, facts, updatedAt: Date.now() };
}

async function finish(vault: Vault, t: Transfer): Promise<SweepResult> {
  const note = { note: "BNB recovered from the one-time address." };
  const next =
    t.direction === "out"
      ? applyEvent(t, "swept", Date.now(), note)
      : applyEvent(t, "swept", Date.now(), note);
  await saveTransfer(vault, next);
  return { transfer: next, status: "swept" };
}
