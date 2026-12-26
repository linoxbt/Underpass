import {
  checkExitRecipient,
  isDelegatedEoaCode,
  WITHDRAW_GRACE_MS,
  type Transfer,
  laterDepositTimes,
  ownCommitments,
  depositRatePerDay,
  estimateGateWait,
  evaluateGate,
  MIN_QUOTE_LIFE_TO_RELAY_MS,
  applyEvent,
  waitRuleOf,
  type GateRule,
  type GateStatus,
  type InTransfer,
} from "@underpass/core";
import type { Address, Hex } from "viem";
import { findDeposit, loadPoolActivity } from "../asp";
import { network } from "../network";
import { findNote, savePool } from "../pools";
import { loadTransfers, saveTransfer } from "../transfers";
import type { Vault } from "../vault";
import { failedBeforeRelay, prepareRelayedSwap, prepareRelayedWithdraw } from "../withdraw";
import { errorMessage, publicClient } from "./common";
import { openOneTimePool, poolName } from "./in";

export type GateView = GateStatus & {
  etaSeconds: number | null;
  ratePerDay: number;
  /** Unix seconds of the deposit, and of the later deposits that count, for the release wait. */
  depositedAt: number;
  laterTimes: number[];
};

/**
 * How close a note is to the anonymity gate, for the exit page and the receipt. `own` holds
 * the user's other transfers, whose deposits don't count toward the crowd.
 */
export async function gateFor(
  commitment: string,
  own: readonly Transfer[],
  rule: GateRule,
): Promise<GateView | null> {
  const activity = await loadPoolActivity();
  const dep = findDeposit(activity, commitment as Hex);
  if (!dep) return null;
  const now = Math.floor(Date.now() / 1000);
  const laterTimes = laterDepositTimes(
    activity.deposits,
    dep.asset,
    dep.timestamp,
    ownCommitments(own),
    // Only deposits as large as this note could have paid its withdrawal.
    dep.value,
  );
  const status = evaluateGate(dep.timestamp, laterTimes.length, now, rule);
  const ratePerDay = depositRatePerDay(activity.deposits, dep.asset, now, 30, dep.value);
  return {
    ...status,
    ratePerDay,
    etaSeconds: estimateGateWait(status, ratePerDay),
    depositedAt: dep.timestamp,
    laterTimes,
  };
}

/** What an exit recipient is checked against: this browser's one-time addresses and the pool. */
export function exitKnown(transfers: readonly Transfer[], owner?: string) {
  const oneTimeAddresses = transfers.flatMap((x) =>
    x.facts.oneTimeBscAddress ? [x.facts.oneTimeBscAddress] : [],
  );
  const contracts = Object.values(network.privacyPools?.contracts ?? {});
  return { oneTimeAddresses, owner, contracts };
}

/** Whether an exit is with the relayer and its result not yet known. */
export function exitInFlight(t: InTransfer): boolean {
  return t.step === "exiting";
}

/** Whether a bridge-in note has been taken out through Private exit. */
export function hasExited(t: InTransfer): boolean {
  return t.step === "withdrawn";
}

/**
 * Private exit: the relayer withdraws a bridge-in note to an address the user names. The
 * relayer pays gas and signs the transaction, so nothing links the recipient to the
 * one-time address or to Zcash. Refused until the anonymity gate is open, unless forced;
 * a note whose deposit isn't in the ASP snapshot yet counts as closed.
 *
 * The transfer moves to `exiting` before the relay, so a reload or an unclear relayer error
 * leaves it there and the runner settles it: a spent note means the exit landed.
 */
export async function exitNote(
  vault: Vault,
  t: InTransfer,
  recipient: Address,
  opts: { force?: boolean; token?: "BNB" | "USDT"; waitDeposits?: number } = {},
): Promise<InTransfer> {
  const token = opts.token ?? "BNB";
  if (t.step !== "in_pool" || !t.facts.noteCommitment)
    throw new Error("This note is not ready to exit.");

  const pool = await openOneTimePool(vault, t.id);
  await pool.discoverNotes();
  const note = await findNote(pool, t.facts.noteCommitment);
  if (note?.status === "SPENT") {
    // An earlier exit landed after its grace window had already put the transfer back.
    await savePool(pool, { store: vault, name: poolName(t.id) });
    const landed = applyEvent(t, "exit_sent", Date.now(), {
      facts: { exitStartedAt: t.facts.exitStartedAt ?? Date.now() },
    });
    const done = applyEvent(landed, "exit_confirmed", Date.now(), {
      facts: { exitedAt: Date.now() },
    });
    await saveTransfer(vault, done);
    return done;
  }
  if (note?.status !== "ACTIVE") throw new Error("The note is not spendable yet.");

  const check = checkExitRecipient(recipient, exitKnown(await loadTransfers(vault), vault.owner));
  if (!check.ok) throw new Error(check.reason);
  const code = await publicClient.getCode({ address: recipient });
  if (code && code !== "0x" && !isDelegatedEoaCode(code)) {
    throw new Error("That address is a contract. Exit to a plain wallet address.");
  }

  const gate = await gateFor(
    t.facts.noteCommitment,
    await loadTransfers(vault),
    waitRuleOf(opts.waitDeposits === undefined ? t.facts : { waitDeposits: opts.waitDeposits }),
  );
  if (!opts.force) {
    if (!gate)
      throw new Error("This note's deposit isn't in the ASP snapshot yet; try again shortly.");
    if (!gate.ready) throw new Error("The anonymity wait is not over for this note.");
  }

  // Quote first, so a refused swap (too large, no route) leaves the transfer untouched.
  const swap =
    token === "USDT"
      ? await prepareRelayedSwap(pool, note, recipient, MIN_QUOTE_LIFE_TO_RELAY_MS)
      : null;
  const prepared = swap
    ? null
    : await prepareRelayedWithdraw(pool, note, recipient, MIN_QUOTE_LIFE_TO_RELAY_MS);
  const fee = swap ? swap.fee : (prepared?.fee ?? 0n);
  const sent = applyEvent(t, "exit_sent", Date.now(), {
    facts: {
      exitStartedAt: Date.now(),
      exitRecipient: recipient,
      relayerFee: fee.toString(),
      ...(swap ? { exitToken: "USDT" as const, exitMinOut: swap.minOut.toString() } : {}),
      ...(opts.waitDeposits !== undefined ? { waitDeposits: opts.waitDeposits } : {}),
      ...(gate
        ? { laterDepositsAtSpend: gate.laterDeposits, ageAtSpendSeconds: gate.ageSeconds }
        : {}),
    },
  });
  await saveTransfer(vault, sent);
  let receipt;
  try {
    receipt = swap
      ? await pool.relayWithdrawAndSwap(swap.params)
      : await pool.relayWithdraw((prepared as NonNullable<typeof prepared>).option);
  } catch (e) {
    // Certainly not sent: back to in_pool so the exit can simply be tried again. Any other
    // error leaves the transfer in `exiting` for the runner to settle.
    if (failedBeforeRelay(e)) await saveTransfer(vault, exitFailed(sent, errorMessage(e)));
    throw e;
  }
  if (!receipt.status) {
    await saveTransfer(vault, exitFailed(sent, "The relayed withdrawal reverted."));
    throw new Error("The relayed withdrawal reverted. The note is unspent; try again.");
  }
  await savePool(pool, { store: vault, name: poolName(t.id) });
  const done = applyEvent(sent, "exit_confirmed", Date.now(), {
    facts: { exitTx: receipt.txHash, exitedAt: Date.now() },
  });
  await saveTransfer(vault, done);
  return done;
}

/** An exit that certainly spent nothing: back to `in_pool`, without the in-flight mark. */
function exitFailed(t: InTransfer, error: string): InTransfer {
  const next = applyEvent(t, "exit_failed", Date.now(), { error });
  const facts = { ...next.facts };
  delete facts.exitStartedAt;
  delete facts.exitMinOut;
  delete facts.exitToken;
  return { ...next, facts };
}

/**
 * Settles an exit whose relay result is unknown (a reload, or an unclear relayer error):
 * a spent note means it landed; an unspent note past the grace window means it never will.
 */
export async function trackExit(
  vault: Vault,
  t: InTransfer,
): Promise<{ transfer: InTransfer; waitMs?: number; detail?: string }> {
  if (!t.facts.noteCommitment) return { transfer: t };
  const pool = await openOneTimePool(vault, t.id);
  await pool.discoverNotes();
  const note = await findNote(pool, t.facts.noteCommitment);
  if (note?.status === "SPENT") {
    await savePool(pool, { store: vault, name: poolName(t.id) });
    const done = applyEvent(t, "exit_confirmed", Date.now(), {
      facts: { exitedAt: Date.now() },
    });
    await saveTransfer(vault, done);
    return { transfer: done };
  }
  const started = t.facts.exitStartedAt ?? t.updatedAt;
  if (Date.now() - started > WITHDRAW_GRACE_MS) {
    const back = exitFailed(t, "The relayer never sent the exit; the note is unspent.");
    await saveTransfer(vault, back);
    return { transfer: back };
  }
  return { transfer: t, waitMs: 30_000, detail: "Waiting for the relayed exit" };
}
