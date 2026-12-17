import {
  ANONYMITY_GATE_DEFAULTS,
  countLaterDeposits,
  depositRatePerDay,
  estimateGateWait,
  evaluateGate,
  type GateStatus,
  type InTransfer,
} from "@underpass/core";
import type { Address, Hex } from "viem";
import { findDeposit, loadPoolActivity } from "../asp";
import { network } from "../network";
import { findNote, savePool } from "../pools";
import { saveTransfer } from "../transfers";
import type { Vault } from "../vault";
import { openOneTimePool } from "./in";

export type GateView = GateStatus & { etaSeconds: number | null; ratePerDay: number };

/** How close a note is to the anonymity gate, for the exit page and the receipt. */
export async function gateFor(commitment: string): Promise<GateView | null> {
  const activity = await loadPoolActivity();
  const dep = findDeposit(activity, commitment as Hex);
  if (!dep) return null;
  const now = Math.floor(Date.now() / 1000);
  const later = countLaterDeposits(activity.deposits, dep.asset, dep.timestamp);
  const status = evaluateGate(dep.timestamp, later, now, ANONYMITY_GATE_DEFAULTS);
  const ratePerDay = depositRatePerDay(activity.deposits, dep.asset, now);
  return { ...status, ratePerDay, etaSeconds: estimateGateWait(status, ratePerDay) };
}

/**
 * Private exit: the relayer withdraws a bridge-in note to an address the user names. The
 * relayer pays gas and signs the transaction, so nothing links the recipient to the
 * one-time address or to Zcash. Refused until the anonymity gate is open, unless forced.
 */
export async function exitNote(
  vault: Vault,
  t: InTransfer,
  recipient: Address,
  opts: { force?: boolean } = {},
): Promise<InTransfer> {
  if (t.step !== "in_pool" || !t.facts.noteCommitment)
    throw new Error("This note is not ready to exit.");
  if (t.facts.exitTx) throw new Error("This note has already exited.");
  const gate = await gateFor(t.facts.noteCommitment);
  if (!opts.force && gate && !gate.ready)
    throw new Error("The anonymity gate is still closed for this note.");

  const pools = network.privacyPools;
  if (!pools) throw new Error(network.unavailable.privacyPools ?? "Privacy Pools unavailable");
  const pool = await openOneTimePool(vault, t.id);
  await pool.discoverNotes();
  const note = await findNote(pool, t.facts.noteCommitment);
  if (note?.status !== "ACTIVE") throw new Error("The note is not spendable yet.");

  const prepared = await pool.prepareWithdraw({
    inputCommitments: [note.commitment],
    amount: note.value,
    tokenId: pools.nativeAsset,
    recipientAddress: recipient,
  });
  const option = prepared.relayerOptions[0];
  if (!option) throw new Error("The relayer returned no quote for this withdrawal.");
  const receipt = await pool.relayWithdraw(option);
  if (!receipt.status) throw new Error("The relayed withdrawal reverted.");
  await savePool(pool, { store: vault, name: `pool/in/${t.id}` });

  const next: InTransfer = {
    ...t,
    updatedAt: Date.now(),
    facts: {
      ...t.facts,
      exitTx: receipt.txHash,
      exitRecipient: recipient,
      ...(gate ? { laterDepositsAtSpend: gate.laterDeposits } : {}),
    },
    history: [...t.history, { step: t.step, at: Date.now(), event: "exited_privately" }],
  };
  await saveTransfer(vault, next);
  return next;
}
