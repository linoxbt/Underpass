import {
  ANONYMITY_GATE_DEFAULTS,
  checkExitRecipient,
  isDelegatedEoaCode,
  WITHDRAW_GRACE_MS,
  type Transfer,
  countLaterDeposits,
  depositRatePerDay,
  estimateGateWait,
  evaluateGate,
  MIN_QUOTE_LIFE_TO_RELAY_MS,
  type GateStatus,
  type InTransfer,
} from "@underpass/core";
import type { Address, Hex } from "viem";
import { findDeposit, loadPoolActivity } from "../asp";
import { network } from "../network";
import { findNote, savePool } from "../pools";
import { loadTransfers, saveTransfer } from "../transfers";
import type { Vault } from "../vault";
import { failedBeforeRelay, prepareRelayedWithdraw } from "../withdraw";
import { publicClient } from "./common";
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

/** What an exit recipient is checked against: this browser's one-time addresses and the pool. */
export function exitKnown(transfers: readonly Transfer[], owner?: string) {
  const oneTimeAddresses = transfers.flatMap((x) =>
    x.facts.oneTimeBscAddress ? [x.facts.oneTimeBscAddress] : [],
  );
  const contracts = Object.values(network.privacyPools?.contracts ?? {});
  return { oneTimeAddresses, owner, contracts };
}

/** Whether an exit was handed to the relayer recently enough that it may still land. */
export function exitInFlight(t: InTransfer, now = Date.now()): boolean {
  const at = t.facts.exitStartedAt;
  return at !== undefined && !hasExited(t) && now - at < WITHDRAW_GRACE_MS;
}

/** Whether a bridge-in note has been taken out through Private exit. */
export function hasExited(t: InTransfer): boolean {
  return Boolean(t.facts.exitTx ?? t.facts.exitedAt);
}

/**
 * Private exit: the relayer withdraws a bridge-in note to an address the user names. The
 * relayer pays gas and signs the transaction, so nothing links the recipient to the
 * one-time address or to Zcash. Refused until the anonymity gate is open, unless forced;
 * a note whose deposit isn't in the ASP snapshot yet counts as closed.
 *
 * The exit is recorded before it is relayed, so after a reload a spent note is read as
 * this exit having landed rather than as an error.
 */
export async function exitNote(
  vault: Vault,
  t: InTransfer,
  recipient: Address,
  opts: { force?: boolean } = {},
): Promise<InTransfer> {
  if (t.step !== "in_pool" || !t.facts.noteCommitment)
    throw new Error("This note is not ready to exit.");
  if (hasExited(t)) throw new Error("This note has already exited.");

  const pool = await openOneTimePool(vault, t.id);
  await pool.discoverNotes();
  const note = await findNote(pool, t.facts.noteCommitment);

  // An exit relayed before a reload: the note is spent, so it landed.
  if (note?.status === "SPENT" && t.facts.exitStartedAt) {
    return record(
      vault,
      t,
      {
        exitedAt: Date.now(),
        exitRecipient: t.facts.exitRecipient ?? recipient,
      },
      "Found the exit already done after a reload.",
    );
  }
  if (note?.status !== "ACTIVE") throw new Error("The note is not spendable yet.");
  // A relay that errored without saying whether it went out may still land; don't race it.
  if (exitInFlight(t)) {
    const at = new Date((t.facts.exitStartedAt ?? 0) + WITHDRAW_GRACE_MS).toLocaleTimeString();
    throw new Error(`An exit is still with the relayer. Check again after ${at}.`);
  }

  const check = checkExitRecipient(recipient, exitKnown(await loadTransfers(vault), vault.owner));
  if (!check.ok) throw new Error(check.reason);
  const code = await publicClient.getCode({ address: recipient });
  if (code && code !== "0x" && !isDelegatedEoaCode(code)) {
    throw new Error("That address is a contract. Exit to a plain wallet address.");
  }

  const gate = await gateFor(t.facts.noteCommitment);
  if (!opts.force) {
    if (!gate)
      throw new Error("This note's deposit isn't in the ASP snapshot yet; try again shortly.");
    if (!gate.ready) throw new Error("The anonymity gate is still closed for this note.");
  }

  const prepared = await prepareRelayedWithdraw(pool, note, recipient, MIN_QUOTE_LIFE_TO_RELAY_MS);
  const started = await record(vault, t, { exitStartedAt: Date.now(), exitRecipient: recipient });
  let receipt;
  try {
    receipt = await pool.relayWithdraw(prepared.option);
  } catch (e) {
    // Certainly not sent: clear the mark so the exit can simply be tried again.
    if (failedBeforeRelay(e)) {
      const facts = { ...started.facts };
      delete facts.exitStartedAt;
      await saveTransfer(vault, { ...started, facts, updatedAt: Date.now() });
    }
    throw e;
  }
  if (!receipt.status) {
    // A reverted withdrawal spent nothing; clear the mark so the exit can be tried again.
    const facts = { ...started.facts };
    delete facts.exitStartedAt;
    await saveTransfer(vault, { ...started, facts, updatedAt: Date.now() });
    throw new Error("The relayed withdrawal reverted. The note is unspent; try again.");
  }
  await savePool(pool, { store: vault, name: `pool/in/${t.id}` });
  return record(
    vault,
    started,
    {
      exitTx: receipt.txHash,
      exitedAt: Date.now(),
      relayerFee: prepared.fee.toString(),
      ...(gate ? { laterDepositsAtSpend: gate.laterDeposits } : {}),
    },
    undefined,
    "exited_privately",
  );
}

async function record(
  vault: Vault,
  t: InTransfer,
  facts: InTransfer["facts"],
  note?: string,
  event?: string,
): Promise<InTransfer> {
  const now = Date.now();
  const next: InTransfer = {
    ...t,
    updatedAt: now,
    facts: { ...t.facts, ...facts },
    history:
      event || note
        ? [
            ...t.history,
            {
              step: t.step,
              at: now,
              event: event ?? "exited_privately",
              ...(note ? { note } : {}),
            },
          ]
        : t.history,
  };
  await saveTransfer(vault, next);
  return next;
}
