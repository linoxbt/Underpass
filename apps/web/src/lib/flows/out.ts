import {
  clampWaitDeposits,
  applyEvent,
  retryTransfer,
  bridgeOutQuote,
  confidentialAccountId,
  laterDepositTimes,
  pickReleaseDelaySeconds,
  releaseWaitSeconds,
  releaseWindowOf,
  depositRatePerDay,
  estimateGateWait,
  ownCommitments,
  createTransfer,
  MIN_QUOTE_LIFE_TO_PREPARE_MS,
  RelayerQuoteError,
  evaluateGate,
  holdPayoutQuote,
  newTransferId,
  nextPartAmount,
  nextSplitAmount,
  planSplit,
  splitProblem,
  PART_GAP_MS,
  pickPayoutAt,
  planPayoutParts,
  type PaidPart,
  type SplitPart,
  type TransferId,
  resumeSignedSend,
  resumeWithdrawing,
  shieldedPayoutAddress,
  swapOutcome,
  type OutTransfer,
  type Transfer,
  canAutoRetry,
  nextStep,
  READ_ONLY_STEPS,
  acceptedFloor,
  minOutAt,
  rateFloor,
  checkExitRecipient,
  isDelegatedEoaCode,
  MIN_QUOTE_LIFE_TO_RELAY_MS,
  SPLIT_MIN_PART_WEI,
  WAIT_DEPOSITS,
  waitRuleOf,
} from "@underpass/core";
import type { AccountExport, PreparedTransaction } from "@0xbow/privacy-pools-v2-sdk";
import { formatEther, getAddress, TransactionNotFoundError, type Address, type Hex } from "viem";
import { findDeposit, loadPoolActivity } from "../asp";
import { env } from "../env";
import { duration, fmtZec } from "../format";
import { readHeldZec } from "../confidential";
import { newOneTimeKey, type OneTimeKey } from "../keys";
import { network } from "../network";
import { getQuote, getStatus, OneClickError, submitDepositTx } from "../oneclick";
import {
  loadDepositRecord,
  prepareDeposit,
  prepareUsdtDepositRecord,
  recordDepositSent,
  restoreDepositSecret,
  settleDeposit,
  type DepositRecord,
} from "../deposit";
import { findNote, poolNotes, savePool, type PoolNote, type PoolSession } from "../pools";
import {
  prepareRelayedUsdtWithdraw,
  relayUsdtWithdraw,
  usdtAllowance,
  usdtBalance,
  usdtTransfer,
  yieldStillRelayable,
  type PreparedYieldRelay,
} from "../yield";
import {
  archiveDraft,
  discardTransfer,
  loadDiscarded,
  restoreDiscarded,
  loadOneTimeKey,
  loadTransfer,
  loadTransfers,
  saveOneTimeKey,
  saveTransfer,
} from "../transfers";
import { tryTransferLock, withPoolAccount } from "../locks";
import { draftMayHaveDeposited } from "./draft";
import {
  HoldBelowFloor,
  holdFloorApplies,
  holdOutFloor,
  HOLD_OUT_FLOOR_BPS,
  HOLD_LATE_FLOOR_BPS,
  IN_FLIGHT,
  payoutMaySettle,
  secureRandom01,
  sendHeldZec,
} from "./hold";
import { exitKnown, gateFor } from "./exit";

export { draftMayHaveDeposited };
import type { Vault } from "../vault";
import {
  failedBeforeRelay,
  prepareRelayedWithdraw,
  stillRelayable,
  type PreparedRelay,
} from "../withdraw";
import {
  MINUTE,
  SECOND,
  broadcast,
  declined,
  NOT_SIGNED,
  rawNonce,
  rebroadcast,
  checkSignedSend,
  errorMessage,
  hasPendingTx,
  readRetryDelay,
  transientNetworkError,
  withReadBackoff,
  publicClient,
  walletPublicClient,
  signTransfer,
  transferGasReserve,
  type Advance,
} from "./common";

export type OutContext = {
  vault: Vault;
  /** The user's own Privacy Pools account, opened from their signature. */
  pool: PoolSession;
  owner: Address;
  /**
   * Reuse a note discovery this recent (in ms) instead of discovering again. The background
   * runner sets it, so many waiting transfers share one discovery per pass instead of each
   * decrypting every record. Left out, every step discovers afresh.
   */
  refreshReuseMs?: number;
};

/** When each owner's pool account was last discovered and saved. */
const lastRefresh = new Map<string, number>();

const poolVaultName = (owner: Address) => `pool/${owner.toLowerCase()}`;

/** Runs `fn` holding the main pool account's lock, after reloading it from the vault. */
function pooled<T>(ctx: OutContext, fn: () => Promise<T>): Promise<T> {
  return withPoolAccount(
    ctx.owner,
    async () => {
      const saved = await ctx.vault.get<AccountExport>(poolVaultName(ctx.owner));
      if (saved) await ctx.pool.importAccount(saved);
    },
    fn,
  );
}

/**
 * Discovers the account's notes and saves the result. `pooled` reloads the account from the
 * vault before every step, so a status discovery found (the ASP's approval, a spend) is lost
 * to the next step unless it is saved. Discovery rebuilds notes without their deposit secret;
 * every bridge out's secret is put back from its deposit record first, so ragequit stays
 * possible for all of them.
 */
async function refreshPool(ctx: OutContext): Promise<void> {
  const owner = ctx.owner.toLowerCase();
  const reuse = ctx.refreshReuseMs ?? 0;
  // A discovery this recent was saved to the vault, and `pooled` has just loaded it.
  if (reuse > 0 && Date.now() - (lastRefresh.get(owner) ?? 0) < reuse) return;
  await ctx.pool.discoverNotes();
  for (const other of await loadTransfers(ctx.vault)) {
    if (other.direction !== "out") continue;
    const record = await loadDepositRecord(ctx.vault, other.id);
    if (record) await restoreDepositSecret(ctx.pool, record.pendingNote);
  }
  await savePool(ctx.pool, { store: ctx.vault, name: poolVaultName(ctx.owner) });
  lastRefresh.set(owner, Date.now());
}

/** The note is not spendable yet; the step waits and checks again rather than failing. */
class NoteNotReady extends Error {}

/** Whether this build offers the private-shard hold (NEXT_PUBLIC_ENABLE_HOLD). */
export const holdAvailable = env.NEXT_PUBLIC_ENABLE_HOLD;

/** Sends a prepared transaction from the user's wallet and returns its hash. */
export type SendTx = (tx: PreparedTransaction) => Promise<Hex>;

/**
 * Step 1 of bridge out: deposit BNB into the pool from the user's wallet. The deposit is
 * public by design; the privacy comes from the withdrawal the pool later makes on its own.
 * See `lib/deposit.ts` for why the note is saved before the wallet sends anything.
 */
/** The grids bridge-out amounts must sit on (BNB in wei, USDT in its 18-decimal unit). */
export const ROUND_BNB = 10n ** 16n;
export const ROUND_USDT = 10n ** 18n;

export async function startBridgeOut(
  ctx: OutContext,
  input: {
    amountWei: bigint;
    zcashRecipient: string;
    hold?: boolean;
    /** Go once the ASP approves, without the anonymity gate. */
    fast?: boolean;
    /** How many later deposits to wait for; one when left out. Ignored with `fast`. */
    waitDeposits?: number;
    /** The estimate the user saw: its ZEC out for its BNB in sets the rate floor. */
    estimate?: { zecOut: bigint; swapIn: bigint };
    /** Pay in USDT: `amountWei` is then the most USDT to spend, in its 18-decimal unit. */
    payToken?: "USDT";
    /**
     * Split withdrawal: the note leaves the pool in `parts` parts of random size at random
     * times, to these shielded addresses (1 to 5; `zcashRecipient` is ignored).
     */
    split?: { parts: number; recipients: string[] };
  },
  sendTx: SendTx,
): Promise<OutTransfer> {
  const usdt = input.payToken === "USDT";
  // The withdrawal is the deposit less a fee, so a distinctive amount would pair them.
  // Round amounts only: 0.01 BNB steps, or whole dollars.
  if (input.amountWei % (usdt ? ROUND_USDT : ROUND_BNB) !== 0n) {
    throw new Error(
      usdt
        ? "Use a whole-dollar amount: an odd amount pairs your deposit with its withdrawal."
        : "Use a round amount (0.01 BNB steps): an odd amount pairs your deposit with its withdrawal.",
    );
  }
  // Payouts go to shielded receivers only, whatever the caller passed.
  const split = input.split;
  let splitRecipients: string[] | undefined;
  if (split) {
    if (usdt) throw new Error("Split withdrawals are for BNB; pay in BNB to split.");
    splitRecipients = split.recipients.map((r) => shieldedPayoutAddress(r, network.network));
    const problem = splitProblem(input.amountWei, split.parts, splitRecipients);
    if (problem) throw new Error(problem);
  }
  const zcashRecipient =
    splitRecipients?.[0] ?? shieldedPayoutAddress(input.zcashRecipient, network.network);
  const floor = input.estimate && rateFloor(input.estimate.zecOut, input.estimate.swapIn);
  if (!floor) {
    throw new Error("No rate to hold the swap to yet. Wait for the estimate, then try again.");
  }
  const waitDeposits = clampWaitDeposits(input.waitDeposits ?? WAIT_DEPOSITS.start);
  let t = createTransfer("out", network.network, newTransferId(), Date.now(), {
    amountIn: input.amountWei.toString(),
    zcashRecipient,
    minZecPerBnb: floor.toString(),
    ...(input.hold && holdAvailable ? { holdRequested: true } : {}),
    waitDeposits,
    ...(input.fast ? { fastMode: true } : {}),
    releaseDelaySeconds: pickReleaseDelaySeconds(
      secureRandom01(),
      releaseWindowOf({ waitDeposits }),
    ),
    ...(usdt ? { payToken: "USDT" as const, usdtIn: input.amountWei.toString() } : {}),
    ...(split && splitRecipients ? { splitParts: split.parts, splitRecipients } : {}),
  });
  if (usdt && (await usdtBalance(ctx.owner, walletPublicClient)) < input.amountWei) {
    throw new Error("Your wallet holds less USDT than that.");
  }
  await saveTransfer(ctx.vault, t);

  // Builds the deposit proof (in the proving worker) and saves the note before sending.
  const record = await pooled(ctx, async () => {
    const r = usdt
      ? await prepareUsdtDepositRecord(ctx.vault, t.id, ctx.pool, input.amountWei)
      : await prepareDeposit(ctx.vault, t.id, ctx.pool, input.amountWei);
    // Save the account now, so a deposit from another tab starts after this note's index.
    await savePool(ctx.pool, { store: ctx.vault, name: poolVaultName(ctx.owner) });
    return r;
  });
  t = {
    ...t,
    facts: {
      ...t.facts,
      noteCommitment: record.pendingNote.commitment,
      poolLabel: record.pendingNote.label.toString(),
      noteValue: BigInt(record.pendingNote.value).toString(),
    },
    updatedAt: Date.now(),
  };
  await saveTransfer(ctx.vault, t);

  let hash: Hex;
  try {
    hash = await sendDeposit(ctx, record, sendTx);
  } catch (e) {
    if (declined(e)) {
      // Archived, not deleted: a wallet that reports a rejection after it broadcast would
      // otherwise lose the deposit secret, and with it the only way to ragequit the note.
      // The draft comes back by itself if the deposit shows up in the pool.
      await archiveDraft(ctx.vault, t);
      throw new Error(
        `You declined the ${usdt ? "USDT approval or deposit" : "deposit"} in your wallet. No funds went into the pool.`,
      );
    }
    // The wallet may or may not have sent it; the transfer page checks the chain.
    throw e;
  }
  const sent = await recordDepositSent(ctx.vault, t.id, record, hash);
  t = applyEvent(t, "deposit_sent", Date.now(), { facts: { depositTx: hash } });
  await saveTransfer(ctx.vault, t);

  await walletPublicClient.waitForTransactionReceipt({ hash, timeout: 180_000 }).catch(() => null);
  // Settling records the note in the pool account, so it takes the account's lock.
  const settled = await pooled(ctx, () => settleOutDeposit(ctx, t, sent));
  return settled.transfer;
}

/**
 * Sends a prepared deposit from the user's wallet. A USDT deposit first approves the router
 * for the USDT, if the allowance doesn't already cover it, and waits for each approval.
 */
async function sendDeposit(ctx: OutContext, record: DepositRecord, sendTx: SendTx): Promise<Hex> {
  if (record.usdt) {
    const allowance = await usdtAllowance(ctx.owner, walletPublicClient);
    if (allowance < BigInt(record.usdt.maxIn)) {
      for (const approval of record.usdt.approvals) {
        const hash = await sendTx(approval);
        const r = await walletPublicClient.waitForTransactionReceipt({ hash, timeout: 180_000 });
        if (r.status !== "success")
          throw new Error("The USDT approval reverted. Nothing was deposited.");
      }
    }
  }
  return sendTx(record.tx);
}

/**
 * A draft whose deposit was prepared but whose hash never got saved (the page closed while
 * the wallet was open, or the wallet errored). The ASP's snapshot shows whether a deposit
 * with this note's commitment reached the chain; if so it is adopted, otherwise the same
 * prepared deposit may be sent again.
 */
export async function resumeDraftDeposit(
  ctx: OutContext,
  t: OutTransfer,
  sendTx: SendTx,
): Promise<OutTransfer> {
  const record = await loadDepositRecord(ctx.vault, t.id);
  if (!record) throw new Error("This transfer has no prepared deposit.");
  let sent = record;
  if (!record.txHash) {
    const activity = await loadPoolActivity({ fresh: true });
    const onChain = findDeposit(activity, record.pendingNote.commitment as Hex);
    // Sent again only when nothing suggests the first one is still on its way.
    if (!onChain) await assertNoDepositInFlight(ctx.owner, t, "send it again");
    const hash = onChain ? onChain.txHash : await sendDeposit(ctx, record, sendTx);
    sent = await recordDepositSent(ctx.vault, t.id, record, hash);
  }
  const next = applyEvent(t, "deposit_sent", Date.now(), {
    facts: { depositTx: sent.txHash as Hex },
  });
  await saveTransfer(ctx.vault, next);
  // Settling records the note in the pool account, so it takes the account's lock.
  return (await pooled(ctx, () => settleOutDeposit(ctx, next, sent))).transfer;
}

/** How long the runner looks every minute for a prepared deposit that may have been sent. */
export const DRAFT_LOOKUP_MS = 30 * 60_000;

/**
 * A draft with a prepared deposit may have gone out even though the page never heard back
 * from the wallet. Adopts it when the ASP's snapshot shows the note's commitment on-chain;
 * returns null when it isn't there (yet).
 */
async function adoptSentDraft(ctx: OutContext, t: OutTransfer): Promise<OutTransfer | null> {
  if (!t.facts.noteCommitment) return null;
  const record = await loadDepositRecord(ctx.vault, t.id);
  if (!record) return null;
  let sent = record;
  if (!record.txHash) {
    const onChain = findDeposit(await loadPoolActivity(), record.pendingNote.commitment as Hex);
    if (!onChain) return null;
    sent = await recordDepositSent(ctx.vault, t.id, record, onChain.txHash);
  }
  const next = applyEvent(t, "deposit_sent", Date.now(), {
    facts: { depositTx: sent.txHash as Hex },
  });
  await saveTransfer(ctx.vault, next);
  return (await pooled(ctx, () => settleOutDeposit(ctx, next, sent))).transfer;
}

/**
 * Sets aside a draft whose deposit isn't on-chain. Its prepared deposit is kept, so the draft
 * comes back if the deposit lands later ({@link reviveDiscardedDeposits}).
 */
export async function discardDraftOut(ctx: { vault: Vault }, t: OutTransfer): Promise<void> {
  if (t.step !== "draft") throw new Error("Only a deposit that was never sent can be discarded.");
  const record = await loadDepositRecord(ctx.vault, t.id);
  if (!record) {
    await discardTransfer(ctx.vault, t.id);
    return;
  }
  const activity = await loadPoolActivity({ fresh: true });
  if (findDeposit(activity, record.pendingNote.commitment as Hex)) {
    throw new Error("This deposit is on-chain. Use “Check deposit” to pick it up instead.");
  }
  await assertNoDepositInFlight(ctx.vault.owner, t, "discard it");
  await archiveDraft(ctx.vault, t);
}

/** Brings back discarded drafts whose deposit has since shown up in the pool. */
export async function reviveDiscardedDeposits(vault: Vault): Promise<Transfer[]> {
  const discarded = await loadDiscarded(vault);
  if (discarded.length === 0) return [];
  const activity = await loadPoolActivity();
  const revived: Transfer[] = [];
  for (const t of discarded) {
    const record = await loadDepositRecord(vault, t.id);
    if (record && findDeposit(activity, record.pendingNote.commitment as Hex)) {
      revived.push(await restoreDiscarded(vault, t));
    }
  }
  return revived;
}

/** How long after a deposit is prepared before it may be sent again or discarded. */
const DRAFT_SETTLE_MS = 10 * MINUTE;

/**
 * Refuses while the first send may still be on its way: the deposit was prepared only
 * minutes ago, or the wallet has a transaction the chain hasn't mined.
 */
async function assertNoDepositInFlight(owner: Address, t: Transfer, action: string) {
  const age = Date.now() - t.updatedAt;
  if (age < DRAFT_SETTLE_MS) {
    throw new Error(
      `Your wallet may still be sending this deposit. Wait ${duration((DRAFT_SETTLE_MS - age) / 1000)}, then ${action}.`,
    );
  }
  if (await hasPendingTx(owner, walletPublicClient).catch(() => true)) {
    throw new Error(
      "Your wallet has a transaction BNB Chain hasn't mined yet. Let it confirm, or cancel it in your wallet, first.",
    );
  }
}

/** How long a deposit hash may stay unknown before the app looks for it under another hash. */
const DEPOSIT_LOOKUP_AFTER_MS = 3 * MINUTE;
/** How long before a deposit that never appears is reported as not sent (cancelled). */
const DEPOSIT_GIVE_UP_MS = 30 * MINUTE;

async function settleOutDeposit(
  ctx: OutContext,
  t: OutTransfer,
  record: DepositRecord,
): Promise<Advance<OutTransfer>> {
  // The deposit comes from the user's wallet, so its receipt is read on the wallet's RPC
  // (with the other RPC as fallback).
  let r = await settleDeposit(ctx.pool, record, { client: walletPublicClient });
  if (r.state === "pending") {
    const sentAt = [...t.history].reverse().find((h) => h.event === "deposit_sent")?.at;
    const age = Date.now() - (sentAt ?? t.updatedAt);
    // Look in the ASP's snapshot once the deposit is overdue, or straight away when the RPC
    // can't answer: a deposit the ASP lists is mined, whatever an RPC says.
    if (age > DEPOSIT_LOOKUP_AFTER_MS || r.unreachable) {
      const activity = await loadPoolActivity().catch(() => null);
      // A wallet "speed up" mines the same deposit under a new hash; the snapshot finds it by
      // the note's commitment, which no other transaction can carry.
      const onChain = activity && findDeposit(activity, record.pendingNote.commitment as Hex);
      if (onChain) {
        let mined = record;
        if (onChain.txHash.toLowerCase() !== record.txHash?.toLowerCase()) {
          mined = await recordDepositSent(ctx.vault, t.id, record, onChain.txHash);
          t = { ...t, facts: { ...t.facts, depositTx: onChain.txHash }, updatedAt: Date.now() };
          await saveTransfer(ctx.vault, t);
        }
        r = await settleDeposit(ctx.pool, mined, { mined: true });
      } else if (activity && age > DEPOSIT_GIVE_UP_MS && record.txHash && !r.unreachable) {
        // Only a node that answered "no such transaction" counts; a node that failed to answer
        // says nothing about it.
        const known = await walletPublicClient
          .getTransaction({ hash: record.txHash as Hex })
          .then(() => true)
          .catch((e: unknown) => !(e instanceof TransactionNotFoundError));
        if (!known) {
          throw new Error(
            "The deposit never reached BNB Chain (cancelled or dropped in the wallet). No BNB " +
              "left your wallet for it; retry to look again, or start a new transfer.",
          );
        }
      }
    }
  }
  if (r.state === "pending") {
    return {
      transfer: t,
      waitMs: 15 * SECOND,
      detail: r.unreachable
        ? "Can't reach BNB Chain right now. Retrying"
        : "Deposit pending on BNB Chain",
    };
  }
  const next =
    r.state === "reverted"
      ? applyEvent(t, "fail", Date.now(), { error: "The deposit transaction reverted." })
      : applyEvent(t, "deposit_confirmed", Date.now(), {
          facts: {
            noteCommitment: r.commitment,
            poolLabel: r.label,
            noteValue: r.value.toString(),
          },
        });
  if (r.state === "confirmed") {
    await savePool(ctx.pool, { store: ctx.vault, name: poolVaultName(ctx.owner) });
  }
  await saveTransfer(ctx.vault, next);
  return { transfer: next };
}

/** Moves a bridge-out transfer forward by one step, without asking the user anything. */
export function advanceBridgeOut(ctx: OutContext, t: OutTransfer): Promise<Advance<OutTransfer>> {
  return withReadBackoff(t.id, () => advanceBridgeOutStep(ctx, t));
}

async function advanceBridgeOutStep(
  ctx: OutContext,
  t: OutTransfer,
): Promise<Advance<OutTransfer>> {
  const save = async (next: OutTransfer, extra: Omit<Advance<OutTransfer>, "transfer"> = {}) => {
    // A part its split took back (see takeBackWaitingParts) is not saved again.
    if (t.facts.splitOf && !(await loadTransfer(ctx.vault, t.id))) return { transfer: t };
    await saveTransfer(ctx.vault, next);
    return { transfer: next, ...extra };
  };
  if (canAutoRetry(t)) return save(applyEvent(t, "retry", Date.now()));
  try {
    // A take-back handed to the wallet: nothing else moves until it lands or is given up on.
    if (t.facts.ragequitStartedAt !== undefined && RAGEQUIT_FROM.includes(t.step)) {
      return await pooled(ctx, () => settleOutRagequit(ctx, t, save));
    }
    switch (t.step) {
      case "draft": {
        // A prepared deposit the wallet may have sent: adopt it once it shows on-chain.
        if (!draftMayHaveDeposited(t)) return { transfer: t };
        const adopted = await adoptSentDraft(ctx, t);
        if (adopted) return { transfer: adopted };
        // Every minute at first, then every 15 minutes: this only reads, it never sends.
        const fresh = Date.now() - t.updatedAt < DRAFT_LOOKUP_MS;
        return {
          transfer: t,
          waitMs: fresh ? 60_000 : 15 * 60_000,
          detail: "Looking for the deposit on-chain",
        };
      }
      case "depositing": {
        const record = await loadDepositRecord(ctx.vault, t.id);
        if (!record) throw new Error("This transfer has no deposit record.");
        return await pooled(ctx, () => settleOutDeposit(ctx, t, record));
      }

      case "awaiting_asp": {
        await pooled(ctx, () => refreshPool(ctx));
        if (!t.facts.noteCommitment) {
          return { transfer: t, waitMs: MINUTE, detail: "Looking for the deposit's note" };
        }
        const note = await findNote(ctx.pool, t.facts.noteCommitment);
        if (note?.status === "ACTIVE") return save(applyEvent(t, "asp_approved", Date.now()));
        if (note?.status === "REJECTED") return save(applyEvent(t, "asp_rejected", Date.now()));
        // Taken back already (from another tab, or a take-back whose answer was lost).
        if (note?.status === "EXITED") return save(takenBack(t));
        return { transfer: t, waitMs: MINUTE };
      }

      case "gated": {
        // A part of a split: its parent already passed the gate. Back here after an expired
        // quote or a withdrawal that didn't go out, it simply quotes again.
        if (t.facts.splitOf) return save(applyEvent(t, "gate_passed", Date.now()));
        // A split whose parts already started (back here after a withdrawal to a wallet that
        // didn't go out): the deposit's own note is spent, so it goes straight back to its parts.
        if (t.facts.splitPlan) return save(applyEvent(t, "split_started", Date.now()));
        const commitment = t.facts.noteCommitment;
        if (!commitment) throw new Error("This transfer has no note to spend.");
        // A withdrawal to a wallet that was given up on can still land. Checked first, so a
        // late one is found even while the gate is closed.
        if (exitMayHaveLanded(t)) {
          const note = await pooled(ctx, async () => {
            await refreshPool(ctx);
            return findNote(ctx.pool, commitment);
          });
          if (note?.status === "SPENT" && (await exitLandedLate(t))) return save(lateExit(t));
        }
        const activity = await loadPoolActivity();
        const dep = findDeposit(activity, commitment as Hex);
        if (!dep) return { transfer: t, waitMs: MINUTE, detail: "Waiting for the ASP snapshot" };
        const nowSec = Math.floor(Date.now() / 1000);
        const own = ownCommitments(await loadTransfers(ctx.vault));
        // Only deposits as large as this note could have paid its withdrawal.
        const times = laterDepositTimes(
          activity.deposits,
          dep.asset,
          dep.timestamp,
          own,
          dep.value,
        );
        const later = times.length;
        const rule = waitRuleOf(t.facts);
        const gate = evaluateGate(dep.timestamp, later, nowSec, rule);
        if (gate.ready && !t.facts.fastMode) {
          // The gate opens at a moment anyone can compute from public data. Going then would
          // pair the withdrawal with this deposit, so it waits its own random delay first.
          const delay = t.facts.releaseDelaySeconds;
          if (delay === undefined) {
            // A transfer started before the delay existed gets one now.
            const drawn = {
              ...t.facts,
              releaseDelaySeconds: pickReleaseDelaySeconds(
                secureRandom01(),
                releaseWindowOf(t.facts),
              ),
            };
            return save({ ...t, facts: drawn, updatedAt: Date.now() }, { waitMs: SECOND });
          }
          const wait = releaseWaitSeconds(dep.timestamp, times, nowSec, delay, rule);
          if (wait > 0) {
            return {
              transfer: t,
              waitMs: Math.min(wait * 1000, 5 * MINUTE),
              detail: `Wait over. Leaves at a random time, in about ${duration(wait)}, so its timing can't be matched to your deposit`,
            };
          }
        }
        if (gate.ready || t.facts.fastMode) {
          // The ASP can withdraw an approval during the wait; check before spending.
          const note = await pooled(ctx, async () => {
            await refreshPool(ctx);
            return findNote(ctx.pool, commitment);
          });
          if (note?.status === "REJECTED") return save(applyEvent(t, "asp_rejected", Date.now()));
          // Spent while waiting here: a withdrawal given up on has landed after all. Quoting
          // finds its money on the one-time address and goes on to the swap.
          if (note?.status === "SPENT") return save(applyEvent(t, "gate_passed", Date.now()));
          // Taken back already (from another tab, say): record it instead of waiting on it.
          if (note?.status === "EXITED") return save(takenBack(t));
          if (note?.status !== "ACTIVE") {
            return { transfer: t, waitMs: 5 * MINUTE, detail: "Waiting for the ASP's approval" };
          }
          // The user stopped waiting for a quote: nothing leaves until they say.
          if (t.facts.quoteStopped) {
            return {
              transfer: t,
              waitMs: 5 * MINUTE,
              detail: "Stopped before the swap. Take it back, withdraw it, or quote again.",
            };
          }
          if (t.facts.splitParts && t.facts.splitRecipients) {
            return save(
              applyEvent(t, "split_started", Date.now(), {
                facts: {
                  laterDepositsAtSpend: later,
                  ageAtSpendSeconds: gate.ageSeconds,
                  splitPlan: planSplit(
                    Date.now(),
                    t.facts.splitParts,
                    t.facts.splitRecipients,
                    secureRandom01,
                  ),
                },
              }),
              { waitMs: SECOND },
            );
          }
          return save(
            applyEvent(t, "gate_passed", Date.now(), {
              facts: { laterDepositsAtSpend: later, ageAtSpendSeconds: gate.ageSeconds },
            }),
          );
        }
        // The same estimate the exit and pool pages show, from the pool's recent deposit rate.
        const parts = [];
        if (gate.depositsNeeded > 0) {
          parts.push(
            `${String(later)} of ${String(rule.minLaterDeposits)} later ${rule.minLaterDeposits === 1 ? "deposit" : "deposits"}`,
          );
        }
        if (gate.secondsNeeded > 0) {
          parts.push(
            `${String(Math.ceil(gate.secondsNeeded / 3600))} h left of the ${String(
              rule.minAgeSeconds / 3600,
            )} h wait`,
          );
        }
        // The rate of deposits the rule would count: as large as this note, and not exited.
        const eta = estimateGateWait(
          gate,
          depositRatePerDay(activity.deposits, dep.asset, nowSec, 30, dep.value),
        );
        parts.push(eta === null ? "quiet pool, no estimate" : `opens in ~${duration(eta)}`);
        return { transfer: t, waitMs: 5 * MINUTE, detail: parts.join(", ") };
      }

      case "splitting":
        return await advanceSplit(ctx, t, save);

      case "quoting":
        try {
          let stale = false;
          const next = await pooled(ctx, async () => {
            // A part can be taken back by its split while this waits for the pool account;
            // then nothing is withdrawn for it.
            const cur = t.facts.splitOf ? await loadTransfer(ctx.vault, t.id) : t;
            if (cur?.updatedAt !== t.updatedAt) {
              stale = true;
              return t;
            }
            return quoteAndWithdraw(ctx, t);
          });
          if (stale) return { transfer: t, waitMs: SECOND };
          return save(next);
        } catch (e) {
          if (e instanceof NoteNotReady) {
            // Nothing was sent. The ASP's list or the chain will catch up; check again soon.
            return { transfer: t, waitMs: 2 * MINUTE, detail: e.message };
          }
          if (!(e instanceof RateBelowFloor)) throw e;
          // Nothing was withdrawn. Show the user the rate on offer and keep checking.
          const low = {
            ...t,
            facts: {
              ...t.facts,
              lowQuoteOut: e.amountOut.toString(),
              lowQuoteIn: e.swapIn.toString(),
            },
            updatedAt: Date.now(),
          };
          return save(low, {
            waitMs: 15 * MINUTE,
            detail: `1Click offers ${fmtZec(e.amountOut.toString(), 4)} ZEC, below your floor of ${fmtZec(e.minOut.toString(), 4)}. Waiting for a better rate or your OK.`,
          });
        }

      case "withdrawing": {
        // Reached after a reload, or a relay call that errored without saying whether the
        // withdrawal went out. The note, or money on the one-time address, tells us.
        const note = await pooled(ctx, async () => {
          await ctx.pool.discoverNotes();
          return t.facts.noteCommitment
            ? await findNote(ctx.pool, t.facts.noteCommitment)
            : undefined;
        });
        const addr = t.facts.oneTimeBscAddress as Address | undefined;
        const oneTimeBalance = !addr
          ? 0n
          : t.facts.payToken === "USDT"
            ? await usdtBalance(addr)
            : await publicClient.getBalance({ address: addr });
        const quotedAt =
          [...t.history].reverse().find((h) => h.event === "quote_accepted")?.at ?? t.updatedAt;
        switch (
          resumeWithdrawing({
            noteSpent: note?.status === "SPENT",
            oneTimeBalance,
            expected: BigInt(t.facts.amountIn ?? "0"),
            sinceQuoteMs: Date.now() - quotedAt,
          })
        ) {
          case "confirmed":
            return save(applyEvent(t, "withdraw_confirmed", Date.now()));
          case "wait":
            return {
              transfer: t,
              waitMs: 30 * SECOND,
              detail: "Waiting for the withdrawal to land",
            };
          case "failed":
            return save(
              applyEvent(t, "withdraw_failed", Date.now(), {
                note: "The withdrawal did not land in 10 minutes; quoting again.",
              }),
            );
        }
        break;
      }

      case "swapping":
        return await forwardAndTrack(ctx, t, save);

      case "holding": {
        const wait = (t.facts.payoutAt ?? 0) - Date.now();
        if (wait > 0) {
          return {
            transfer: t,
            waitMs: Math.min(wait, 5 * MINUTE),
            detail: `Held on NEAR's private shard; ${partLabel(t.facts)}in about ${duration(wait / 1000)}`,
          };
        }
        const { holdAccount: account } = t.facts;
        if (!account) {
          throw new Error("This transfer is missing its hold account.");
        }
        const key = await loadOneTimeKey(ctx.vault, t.id);
        if (!key) throw new Error("The one-time key for this transfer is missing from the vault.");
        if (confidentialAccountId(key.address) !== account) {
          throw new Error("The vault's one-time key does not match the hold account.");
        }
        // What the account really holds. The payout is sized from it and never from the
        // swap's reported amount, which a refunded payout can make wrong: if the balance
        // can't be read, wait and read it again.
        let held: bigint;
        try {
          held = await readHeldZec(key, account);
        } catch (e) {
          return {
            transfer: t,
            waitMs: 2 * MINUTE,
            detail: `Can't read the private account yet (${errorMessage(e)}); retrying`,
          };
        }

        // A payout whose intent was submitted before a reload is tracked, not sent twice.
        const prior = t.facts.payoutDepositAddress;
        if (prior && !t.facts.payoutIntentHash) {
          const { status } = await getStatus(prior);
          if (swapOutcome(status) === "success" || IN_FLIGHT.has(status) || held === 0n) {
            // What the quote promised, saved with it, so the receipt doesn't show an old amount.
            const quoted = t.facts.payoutQuotedOut;
            const before = (t.facts.payoutsDone ?? []).reduce(
              (a, p) => a + BigInt(p.amountOut),
              0n,
            );
            return save(
              applyEvent(t, "payout_sent", Date.now(), {
                // It counts as an attempt, so a later retry quotes afresh instead of reusing it.
                facts: {
                  payoutAttempts: (t.facts.payoutAttempts ?? 0) + 1,
                  ...(quoted ? { amountOut: (before + BigInt(quoted)).toString() } : {}),
                },
                note: "Found the payout already under way after a reload.",
              }),
              { waitMs: 15 * SECOND },
            );
          }
          if (payoutMaySettle(t.facts.payoutQuotedAt, Date.now(), t.facts.payoutQuoteDeadline)) {
            return {
              transfer: t,
              waitMs: 30 * SECOND,
              detail: "Checking the payout started before the reload",
            };
          }
        }
        if (held === 0n) {
          return {
            transfer: t,
            waitMs: 2 * MINUTE,
            detail: "Waiting for the ZEC to show in the private account",
          };
        }
        let paid: OutTransfer;
        try {
          const parts = t.facts.payoutParts;
          const amount = parts ? nextPartAmount(held, parts) : held;
          // A part that takes everything (what is left is too small for another part) is the
          // last: the parts after it are dropped, so the transfer ends when it lands.
          const sending =
            parts && parts.length > 1 && amount === held
              ? { ...t, facts: { ...t.facts, payoutParts: parts.slice(0, 1) } }
              : t;
          paid = await payOutHold(ctx, sending, key, amount);
        } catch (e) {
          if (!(e instanceof HoldBelowFloor)) throw e;
          return {
            transfer: t,
            waitMs: 10 * MINUTE,
            detail: `1Click would pay ${fmtZec(e.amountOut.toString(), 4)} ZEC, below the ${fmtZec(e.minOut.toString(), 4)} expected. Waiting up to a day for a better quote.`,
          };
        }
        return save(paid, { waitMs: 15 * SECOND, detail: "Payout sent" });
      }

      case "paying_out":
        return await trackPayout(t, save);

      case "exiting":
        return save(...(await pooled(ctx, () => settleOutExit(ctx, t))));

      default:
        return { transfer: t };
    }
  } catch (e) {
    // A step may have saved progress (a signed forward, a quote, a payout address) before it
    // threw; fail from that copy, or the saved facts are overwritten and the retry can't find
    // them.
    const latest = ((await loadTransfer(ctx.vault, t.id)) as OutTransfer | undefined) ?? t;
    // A 1Click outage that outlasted the client's own retries: wait and try this step again.
    if ((e instanceof OneClickError || e instanceof RelayerQuoteError) && e.retryable) {
      // Backs off like a read error: the step sent nothing.
      const waitMs = readRetryDelay(latest.id);
      return {
        transfer: latest,
        waitMs,
        detail: `${e.message} Retrying in ${duration(waitMs / 1000)}.`,
      };
    }
    // Waiting steps only read; a read that failed is tried again rather than stopping here,
    // less often the longer it keeps failing.
    if (READ_ONLY_STEPS.includes(latest.step)) {
      const waitMs = readRetryDelay(latest.id);
      return {
        transfer: latest,
        waitMs,
        detail: `Couldn't read the pool (${errorMessage(e)}). Trying again in ${duration(waitMs / 1000)}.`,
      };
    }
    // A node that didn't answer in time: the step is run again, as after a reload.
    if (transientNetworkError(e)) {
      const waitMs = readRetryDelay(latest.id);
      return {
        transfer: latest,
        waitMs,
        detail: `Couldn't reach the network (${errorMessage(e)}). Trying again in ${duration(waitMs / 1000)}.`,
      };
    }
    return save(applyEvent(latest, "fail", Date.now(), { error: errorMessage(e) }));
  }
}

/** Steps where a part of a split is still taking its note out of the pool. */
const PART_ON_POOL: readonly OutTransfer["step"][] = ["quoting", "withdrawing", "gated"];

function partOnPool(p: OutTransfer): boolean {
  return (
    PART_ON_POOL.includes(p.step) ||
    (p.step === "failed" && p.resumeStep !== undefined && PART_ON_POOL.includes(p.resumeStep))
  );
}

/**
 * A part that has not started its withdrawal: waiting for a quote (a low rate, say), or
 * failed before one. Nothing of it has left the pool, so its parent can take it back.
 */
function partWaiting(p: OutTransfer): boolean {
  const at = p.step === "failed" ? p.resumeStep : p.step;
  return at === "quoting" || at === "gated";
}

/** Whether a split's parent can take back a part that waits to leave, to stop the split. */
export function hasWaitingPart(parent: Transfer, all: readonly Transfer[]): boolean {
  return splitPartsOf(parent, all).some((p) => partOnPool(p) && partWaiting(p));
}

/**
 * Takes back the parts of a split that wait to leave the pool, so the parent can take the
 * rest back or withdraw it to a wallet. Each goes back into the plan, ahead of the parts not
 * sent yet, and its transfer is set aside; if the parent goes on splitting, the part is made
 * again. Refused while a part's withdrawal may be on its way.
 */
async function takeBackWaitingParts(ctx: OutContext, t: OutTransfer): Promise<OutTransfer> {
  const leaving = splitPartsOf(t, await loadTransfers(ctx.vault)).filter(partOnPool);
  if (leaving.length === 0) return t;
  if (leaving.some((p) => !partWaiting(p))) {
    throw new Error("A part is leaving the pool now. Try again once it has left.");
  }
  for (const p of leaving) {
    const c = p.facts.noteCommitment;
    if (c && (await findNote(ctx.pool, c))?.status === "SPENT") {
      throw new Error(
        `Part ${String(p.facts.splitIndex ?? "?")} may have left the pool after all. Check it, then try again.`,
      );
    }
  }
  const back = new Set(leaving.map((p) => p.id));
  const plan: SplitPart[] = [
    ...leaving.map((p) => ({ at: Date.now(), shareBps: 10_000, to: p.facts.zcashRecipient ?? "" })),
    ...(t.facts.splitPlan ?? []),
  ];
  // Each part is set aside holding its own lock, so a tab running it can't start its
  // withdrawal at the same moment. Only tried: the runner takes a part's lock before the pool
  // account's, which this already holds, so waiting here could wait forever.
  await withPartLocks(
    leaving.map((p) => p.id),
    async () => {
      for (const p of leaving) {
        const now = await loadTransfer(ctx.vault, p.id);
        if (now?.updatedAt !== p.updatedAt) {
          throw new Error("A part moved on while it was being taken back. Try again.");
        }
      }
      for (const p of leaving) await archiveDraft(ctx.vault, p);
    },
  );
  const next: OutTransfer = {
    ...t,
    facts: {
      ...t.facts,
      splitPlan: plan,
      splitChildren: (t.facts.splitChildren ?? []).filter((c) => !back.has(c as TransferId)),
    },
    history: [
      ...t.history,
      {
        step: t.step,
        at: Date.now(),
        event: "split_part",
        note: `Took back ${leaving.length === 1 ? "a part" : `${String(leaving.length)} parts`} waiting to leave.`,
      },
    ],
    updatedAt: Date.now(),
  };
  await saveTransfer(ctx.vault, next);
  return next;
}

/** Runs `fn` holding every part's transfer lock, or throws if another tab holds one. */
async function withPartLocks<T>(ids: readonly string[], fn: () => Promise<T>): Promise<T> {
  const [first, ...rest] = ids;
  if (first === undefined) return fn();
  const r = await tryTransferLock(first, () => withPartLocks(rest, fn));
  if (r.busy) throw new Error("A part is busy in another tab. Try again in a moment.");
  return r.value;
}

/** Steps a bridge out can be stopped from: taken back by ragequit, or withdrawn to a wallet. */
const STOPPABLE: readonly OutTransfer["step"][] = [
  "awaiting_asp",
  "gated",
  "quoting",
  "splitting",
  "rejected",
];

/**
 * The step a stop acts from: the transfer's own, or the one a failure there resumes to. Null
 * for a part of a split (its parent stops it) and for a step past the pool.
 */
export function stopStep(t: Transfer): OutTransfer["step"] | null {
  if (t.direction !== "out" || t.facts.splitOf) return null;
  const at = t.step === "failed" ? t.resumeStep : t.step;
  return at && STOPPABLE.includes(at) ? at : null;
}

/**
 * Puts a transfer at the step a stop is sent from: a failure there is resumed, and a wait for
 * a quote goes back to the gate (nothing was withdrawn at `quoting`).
 */
function toStopStep(t: OutTransfer): OutTransfer {
  let cur = t;
  if (cur.step === "failed" && stopStep(cur)) cur = retryTransfer(cur);
  if (cur.step === "quoting") {
    // Stopped, so a withdrawal to a wallet that doesn't go out leaves it waiting, not quoting.
    cur = applyEvent(cur, "quote_expired", Date.now(), {
      facts: { quoteStopped: true },
      unset: ["lowQuoteOut", "lowQuoteIn"],
      note: "Stopped before the withdrawal.",
    });
  }
  return cur;
}

/** Whether a bridge out waits for a quote, or failed there, and can stop at the gate. */
export function canStopQuote(t: Transfer): t is OutTransfer {
  return (
    t.direction === "out" &&
    !t.facts.splitOf &&
    (t.step === "quoting" || (t.step === "failed" && t.resumeStep === "quoting"))
  );
}

/**
 * The user stops waiting for a quote: the note goes back to the gate and stays there, with
 * nothing withdrawn, until they take it back, withdraw it to a wallet, or ask to quote again.
 */
export async function stopQuoteOut(vault: Vault, given: OutTransfer): Promise<OutTransfer> {
  const t = ((await loadTransfer(vault, given.id)) as Transfer | undefined) ?? given;
  if (!canStopQuote(t)) throw new Error("This transfer isn't waiting for a quote.");
  const at = t.step === "failed" ? retryTransfer(t) : t;
  const next = applyEvent(at, "quote_expired", Date.now(), {
    facts: { quoteStopped: true },
    unset: ["lowQuoteOut", "lowQuoteIn"],
    note: "Stopped waiting for a better rate.",
  });
  await saveTransfer(vault, next);
  return next;
}

/**
 * Undoes {@link stopQuoteOut}, or a stop left by a withdrawal to a wallet that didn't go out:
 * the transfer quotes again, or a split sends its next part.
 */
export async function resumeQuoteOut(vault: Vault, given: OutTransfer): Promise<OutTransfer> {
  const t = ((await loadTransfer(vault, given.id)) as Transfer | undefined) ?? given;
  if (
    t.direction !== "out" ||
    (t.step !== "gated" && t.step !== "splitting") ||
    !t.facts.quoteStopped
  ) {
    throw new Error("This transfer isn't stopped.");
  }
  const facts = { ...t.facts };
  delete facts.quoteStopped;
  const next: OutTransfer = { ...t, facts, updatedAt: Date.now() };
  await saveTransfer(vault, next);
  return next;
}

/**
 * Whether the swap can still be stopped: the withdrawal is on the one-time address and no
 * forward to 1Click was ever signed, so nothing can reach 1Click any more.
 */
export function canStopForward(t: Transfer): t is OutTransfer {
  return (
    t.direction === "out" &&
    t.step === "swapping" &&
    Boolean(t.facts.oneTimeBscAddress) &&
    !t.facts.forwardTx &&
    !t.facts.forwardRawTx &&
    !t.facts.priorForwards?.length
  );
}

/**
 * The user won't take the rate on offer for the forward: the transfer stops with the money
 * on the one-time address, where the recovery takes over (or Try again quotes again).
 */
export async function stopForwardOut(vault: Vault, given: OutTransfer): Promise<OutTransfer> {
  const t = ((await loadTransfer(vault, given.id)) as Transfer | undefined) ?? given;
  if (!canStopForward(t)) throw new Error("The swap has already started; it can't be stopped.");
  const token = t.facts.payToken ?? "BNB";
  const next = applyEvent(t, "fail", Date.now(), {
    unset: ["lowQuoteOut", "lowQuoteIn"],
    error: `Stopped before the swap. The ${token} is on the one-time address: recover it below, or try again.`,
  });
  await saveTransfer(vault, next);
  return next;
}

/** The parts a split transfer has made so far, in order. */
export function splitPartsOf(parent: Transfer, all: readonly Transfer[]): OutTransfer[] {
  return all
    .filter((x): x is OutTransfer => x.direction === "out" && x.facts.splitOf === parent.id)
    .sort((a, b) => (a.facts.splitIndex ?? 0) - (b.facts.splitIndex ?? 0));
}

/**
 * What is left of a split deposit in the pool: the unspent note of its label. A partial
 * withdrawal spends the note and leaves the change under a new commitment with the same label.
 */
function currentSplitNote(notes: readonly PoolNote[], t: OutTransfer): PoolNote | undefined {
  const label = t.facts.poolLabel;
  if (!label) return undefined;
  const live = notes.filter(
    (n) =>
      BigInt(n.label) === BigInt(label) &&
      n.status !== "SPENT" &&
      n.status !== "EXITED" &&
      BigInt(n.value) > 0n,
  );
  return live.sort((a, b) => (BigInt(b.value) > BigInt(a.value) ? 1 : -1))[0];
}

/**
 * One step of a split withdrawal. The parts go one at a time, each once the one before has
 * left the pool and its own time has come: a part is a transfer of its own, made at `quoting`
 * with the note it spends, and from there the runner takes it like any bridge out. The part's
 * id is fixed by its number, so a reload between saving the part and saving the parent finds
 * the part instead of making it twice.
 */
async function advanceSplit(
  ctx: OutContext,
  t: OutTransfer,
  save: (
    n: OutTransfer,
    extra?: Omit<Advance<OutTransfer>, "transfer">,
  ) => Promise<Advance<OutTransfer>>,
): Promise<Advance<OutTransfer>> {
  const all = await loadTransfers(ctx.vault);
  const parts = splitPartsOf(t, all);
  const total = t.facts.splitParts ?? parts.length;
  const leaving = parts.find(partOnPool);
  if (leaving) {
    const n = String(leaving.facts.splitIndex ?? "?");
    return {
      transfer: t,
      waitMs: MINUTE,
      detail:
        leaving.step === "failed"
          ? `Part ${n} needs your attention before the next part can leave`
          : `Part ${n} of ${String(total)} is leaving the pool`,
    };
  }
  const plan = t.facts.splitPlan ?? [];
  const [head] = plan;
  if (!head) return save(applyEvent(t, "split_finished", Date.now()));
  // The user chose to withdraw the rest to a wallet, and that withdrawal didn't go out:
  // nothing more is sent as ZEC until they say.
  if (t.facts.quoteStopped) {
    // That withdrawal can still land after it was given up on.
    const named = t.facts.splitNote;
    if (t.facts.exitRecipient && named && !parts.some((p) => p.facts.noteCommitment === named)) {
      const { landed, rest } = await pooled(ctx, async () => {
        await refreshPool(ctx);
        return {
          landed: (await findNote(ctx.pool, named))?.status === "SPENT",
          rest: currentSplitNote(await poolNotes(ctx.pool), t),
        };
      });
      if (landed && (!rest || BigInt(rest.value) < SPLIT_MIN_PART_WEI)) {
        const now = Date.now();
        return save(
          applyEvent(applyEvent(t, "exit_sent", now), "exit_confirmed", now, {
            facts: { exitedAt: now, ...(rest ? { splitRest: BigInt(rest.value).toString() } : {}) },
            note: "The withdrawal to your wallet landed after all.",
          }),
        );
      }
    }
    return {
      transfer: t,
      waitMs: 5 * MINUTE,
      detail: "Stopped. The rest waits in the pool. Withdraw it, take it back, or keep sending.",
    };
  }
  const index = (t.facts.splitChildren?.length ?? 0) + 1;
  const wait = head.at - Date.now();
  if (wait > 0) {
    return {
      transfer: t,
      waitMs: Math.min(wait, 5 * MINUTE),
      detail: `Part ${String(index)} of ${String(total)} leaves at a random time, in about ${duration(wait / 1000)}`,
    };
  }

  const id = `${t.id}-part${String(index)}` as TransferId;
  let part = (await loadTransfer(ctx.vault, id)) as OutTransfer | undefined;
  if (!part) {
    const { note, exitLanded } = await pooled(ctx, async () => {
      await refreshPool(ctx);
      const rest = currentSplitNote(await poolNotes(ctx.pool), t);
      // A withdrawal of the rest to a wallet, given up on, that landed after all: the note it
      // named is spent and no part spent it.
      const named = t.facts.splitNote;
      const landed =
        Boolean(t.facts.exitRecipient) &&
        named !== undefined &&
        !parts.some((p) => p.facts.noteCommitment === named) &&
        (await findNote(ctx.pool, named))?.status === "SPENT";
      return { note: rest, exitLanded: landed };
    });
    if (exitLanded && (!note || BigInt(note.value) < SPLIT_MIN_PART_WEI)) {
      const now = Date.now();
      return save(
        applyEvent(applyEvent(t, "exit_sent", now), "exit_confirmed", now, {
          facts: { exitedAt: now, ...(note ? { splitRest: BigInt(note.value).toString() } : {}) },
          note: "The withdrawal to your wallet landed after all.",
        }),
      );
    }
    if (!note) {
      return {
        transfer: t,
        waitMs: 2 * MINUTE,
        detail: "Looking for the rest of the deposit in the pool",
      };
    }
    // Less than a part can carry: the few gwei of change a whole withdrawal leaves. The relayer
    // would refuse it every time, so the split ends here instead of retrying for good.
    if (BigInt(note.value) < SPLIT_MIN_PART_WEI) {
      return save(
        applyEvent(t, "split_finished", Date.now(), {
          facts: { splitRest: BigInt(note.value).toString() },
          note: `Only ${formatEther(BigInt(note.value))} BNB is left in the pool, too little to withdraw. The split ends here.`,
        }),
      );
    }
    if (note.status === "REJECTED") {
      throw new Error(
        "The ASP withdrew its approval of this deposit, so the rest can't leave the pool privately.",
      );
    }
    if (note.status !== "ACTIVE") {
      return { transfer: t, waitMs: 2 * MINUTE, detail: "Waiting for the pool to list the rest" };
    }
    const amount = nextSplitAmount(BigInt(note.value), plan);
    const gate = t.facts.noteCommitment
      ? await gateFor(t.facts.noteCommitment, all, waitRuleOf(t.facts))
      : null;
    const now = Date.now();
    const facts = {
      noteCommitment: note.commitment,
      noteValue: BigInt(note.value).toString(),
      zcashRecipient: head.to,
      splitOf: t.id,
      splitIndex: index,
      // A note too small to leave the later parts their minimum goes whole, as the last part.
      splitCount: amount === null ? index : total,
      ...(amount !== null ? { splitAmount: amount.toString() } : {}),
      ...(t.facts.poolLabel ? { poolLabel: t.facts.poolLabel } : {}),
      ...(t.facts.depositTx ? { depositTx: t.facts.depositTx } : {}),
      ...(t.facts.minZecPerBnb ? { minZecPerBnb: t.facts.minZecPerBnb } : {}),
      ...(t.facts.holdRequested ? { holdRequested: true } : {}),
      ...(t.facts.fastMode ? { fastMode: true } : {}),
      ...(t.facts.waitDeposits !== undefined ? { waitDeposits: t.facts.waitDeposits } : {}),
      ...(gate
        ? { laterDepositsAtSpend: gate.laterDeposits, ageAtSpendSeconds: gate.ageSeconds }
        : {}),
    };
    const created = createTransfer("out", network.network, id, now, facts);
    part = {
      ...created,
      step: "quoting",
      history: [{ step: "quoting", at: now, event: "split_part" }],
    };
    await saveTransfer(ctx.vault, part);
  }
  const whole = part.facts.splitAmount === undefined;
  // What is left is too small to leave the later parts their minimum: this part takes it all,
  // to its own address. Say so in the history, so the dropped parts aren't a mystery.
  const dropped = whole ? plan.length - 1 : 0;
  const next: OutTransfer = {
    ...t,
    facts: {
      ...t.facts,
      splitPlan: whole ? [] : plan.slice(1),
      splitChildren: [...(t.facts.splitChildren ?? []), id],
      ...(part.facts.noteCommitment ? { splitNote: part.facts.noteCommitment } : {}),
    },
    history:
      dropped > 0
        ? [
            ...t.history,
            {
              step: t.step,
              at: Date.now(),
              event: "split_part",
              note: `After fees the rest was too small for ${String(dropped + 1)} parts, so part ${String(index)} takes all of it to its address and the last ${String(dropped)} ${dropped === 1 ? "part is" : "parts are"} dropped.`,
            },
          ]
        : t.history,
    updatedAt: Date.now(),
  };
  return save(next, {
    waitMs: MINUTE,
    detail: `Part ${String(index)} of ${String(whole ? index : total)} is leaving the pool`,
    created: [part],
  });
}

/** A live quote under the user's rate floor; nothing was withdrawn. */
export class RateBelowFloor extends Error {
  constructor(
    readonly amountOut: bigint,
    readonly swapIn: bigint,
    readonly minOut: bigint,
  ) {
    super("1Click's rate is below the floor this transfer was started with.");
  }
}

/** Steps where a bridge out still waits on the pool and can switch to fast mode. */
const FAST_SWITCHABLE: readonly OutTransfer["step"][] = [
  "draft",
  "depositing",
  "awaiting_asp",
  "gated",
];

export function canGoFast(t: Transfer): t is OutTransfer {
  return (
    t.direction === "out" &&
    !t.facts.fastMode &&
    !t.facts.splitOf &&
    FAST_SWITCHABLE.includes(t.step)
  );
}

/**
 * The user gives up the rest of the anonymity gate: the transfer goes as soon as the ASP
 * approves. Reloaded from the vault so a step the runner just saved isn't overwritten.
 */
export async function goFast(vault: Vault, given: OutTransfer): Promise<OutTransfer> {
  const t = ((await loadTransfer(vault, given.id)) as Transfer | undefined) ?? given;
  if (!canGoFast(t)) throw new Error("This transfer can't switch to fast mode now.");
  const next = { ...t, facts: { ...t.facts, fastMode: true }, updatedAt: Date.now() };
  await saveTransfer(vault, next);
  return next;
}

/** Whether the number of deposits a transfer waits for can still be changed. */
export function canSetWait(t: Transfer): boolean {
  if (t.facts.fastMode) return false;
  return t.direction === "out" ? canGoFast(t) : t.step === "in_pool" && Boolean(t.facts.deliverTo);
}

/** Changes how many later deposits a transfer waits for, with a new random wait to match. */
export async function setWait(vault: Vault, given: Transfer, deposits: number): Promise<Transfer> {
  const t = (await loadTransfer(vault, given.id)) ?? given;
  if (!canSetWait(t)) throw new Error("This transfer's wait can't be changed now.");
  const waitDeposits = clampWaitDeposits(deposits);
  const facts = {
    ...t.facts,
    waitDeposits,
    releaseDelaySeconds: pickReleaseDelaySeconds(
      secureRandom01(),
      releaseWindowOf({ waitDeposits }),
    ),
  };
  const next: Transfer = { ...t, facts, updatedAt: Date.now() };
  await saveTransfer(vault, next);
  return next;
}

/**
 * The user accepts the rate 1Click offered below their floor: the floor moves to just under
 * it, and the next quote goes ahead if the rate hasn't fallen further.
 */
export async function acceptLowQuote(vault: Vault, given: OutTransfer): Promise<OutTransfer> {
  // The runner may have moved the transfer on (a better quote, the swap) since the page read it.
  const t = ((await loadTransfer(vault, given.id)) as Transfer | undefined) ?? given;
  if (t.direction !== "out") throw new Error("There is no quote waiting for your OK.");
  // At quoting nothing is withdrawn yet; at swapping the funds wait on the one-time address
  // because the re-quote before the forward came in under the floor.
  if (
    (t.step !== "quoting" && t.step !== "swapping") ||
    !t.facts.lowQuoteOut ||
    !t.facts.lowQuoteIn
  ) {
    throw new Error("There is no quote waiting for your OK.");
  }
  const floor = acceptedFloor(BigInt(t.facts.lowQuoteOut), BigInt(t.facts.lowQuoteIn));
  if (!floor) throw new Error("That quote can't set a rate.");
  const facts = { ...t.facts, minZecPerBnb: floor.toString() };
  delete facts.lowQuoteOut;
  delete facts.lowQuoteIn;
  const next = { ...t, facts, updatedAt: Date.now() };
  await saveTransfer(vault, next);
  return next;
}

/**
 * Prepare the relayed withdrawal to a fresh one-time address, quote 1Click for what will
 * arrive there, then relay. Done in one go so the quote is fresh when the funds land.
 */
async function quoteAndWithdraw(ctx: OutContext, t: OutTransfer): Promise<OutTransfer> {
  const commitment = t.facts.noteCommitment;
  const recipient = t.facts.zcashRecipient;
  if (!commitment || !recipient) throw new Error("This transfer is missing its note or recipient.");
  // Read the note's status fresh: the vault's copy can predate the ASP's approval.
  await refreshPool(ctx);
  const note = await findNote(ctx.pool, commitment);
  if (!note) throw new Error("The note is not in this pool account.");
  if (note.status === "SPENT") {
    // An earlier withdrawal for this transfer that landed after its grace period: its money is
    // on the one-time address, so the bridge goes on to the swap instead of failing.
    const addr = t.facts.oneTimeBscAddress as Address | undefined;
    const expected = BigInt(t.facts.amountIn ?? "0");
    const landed = !addr
      ? 0n
      : t.facts.payToken === "USDT"
        ? await usdtBalance(addr)
        : await publicClient.getBalance({ address: addr });
    if (expected > 0n && landed >= expected) {
      const accepted = applyEvent(t, "quote_accepted", Date.now(), {
        note: "The earlier withdrawal landed late.",
      });
      return applyEvent(accepted, "withdraw_confirmed", Date.now());
    }
    // A withdrawal to the user's wallet, given up on, landed after all.
    if (!t.facts.splitOf && (await exitLandedLate(t))) {
      return lateExit(applyEvent(t, "quote_expired", Date.now()));
    }
    // Nothing of the note is left in the pool: what it paid can only be on the one-time
    // address now, so recovering from there is safe.
    await saveTransfer(ctx.vault, {
      ...t,
      facts: { ...t.facts, noteSpent: true },
      updatedAt: Date.now(),
    });
    throw new Error(
      "This note is already spent. If an earlier withdrawal for this transfer landed late, its " +
        "BNB is on the one-time address; check it before retrying.",
    );
  }
  if (note.status === "PENDING") {
    throw new NoteNotReady("Confirming the ASP's approval before withdrawing");
  }
  if ((note.status === "REJECTED" || note.status === "EXITED") && !t.facts.splitOf) {
    // Nothing was withdrawn. Back at the gate, a declined note goes to `rejected` and one
    // already taken back is recorded as exited; either way the user can act from there.
    return applyEvent(t, "quote_expired", Date.now(), {
      unset: ["lowQuoteOut", "lowQuoteIn"],
      note: `The note can't be spent: the ASP shows it as ${note.status}.`,
    });
  }
  if (note.status !== "ACTIVE") {
    throw new Error(
      t.facts.splitOf
        ? `This part can't leave: the ASP shows the note as ${note.status}. Take the rest back from the split transfer.`
        : `The note can't be spent while the ASP shows it as ${note.status}.`,
    );
  }

  let key = await loadOneTimeKey(ctx.vault, t.id);
  if (!key) {
    key = newOneTimeKey();
    await saveOneTimeKey(ctx.vault, t.id, key);
  }

  // The relayer's fee commitment lives about 60 s and the 1Click quote has to fit inside it.
  // If the 1Click quote took too long, prepare again; nothing has been sent yet.
  // A USDT note is ppUSDT shares: the relayer unwraps them to USDT for the one-time address
  // and tops it up with a little BNB, the gas for the USDT transfer into 1Click.
  const usdt = t.facts.payToken === "USDT";
  let prepared: PreparedRelay | PreparedYieldRelay | undefined;
  let q: Awaited<ReturnType<typeof getQuote>> | undefined;
  let swapIn = 0n;
  /** What the withdrawal pays the one-time address, in wei (BNB only). */
  let lands: bigint | undefined;
  let holdAccount: string | undefined;
  const live = (p: PreparedRelay | PreparedYieldRelay) =>
    "relayParams" in p ? yieldStillRelayable(p) : stillRelayable(p);
  for (let attempt = 1; attempt <= 2 && !(prepared && q && live(prepared)); attempt++) {
    if (usdt) {
      const p = await prepareRelayedUsdtWithdraw(ctx.pool, note, key.address, {
        minLifeMs: MIN_QUOTE_LIFE_TO_PREPARE_MS,
        extraGas: true,
      });
      prepared = p;
      // The least the router pays out; anything above it stays on the one-time address.
      swapIn = p.minUsdtOut;
    } else {
      const p = await prepareRelayedWithdraw(
        ctx.pool,
        note,
        key.address,
        MIN_QUOTE_LIFE_TO_PREPARE_MS,
        t.facts.splitAmount ? BigInt(t.facts.splitAmount) : undefined,
      );
      prepared = p;
      lands = p.amount;
      swapIn = p.amount - (await transferGasReserve());
    }
    if (swapIn <= 0n) throw new Error("The note is too small to cover the relayer fee and gas.");

    // With the hold, ZEC lands in the one-time key's own Confidential Intents account.
    holdAccount =
      t.facts.holdRequested && holdAvailable ? confidentialAccountId(key.address) : undefined;
    q = await getQuote(
      bridgeOutQuote({
        dry: false,
        now: Date.now(),
        amountWei: swapIn,
        zcashRecipient: recipient,
        refundTo: key.address,
        ...(holdAccount ? { hold: { nearAccount: holdAccount } } : {}),
        ...(usdt ? { origin: "USDT" as const } : {}),
      }),
    );
  }
  if (!prepared || !q || !live(prepared)) {
    throw new RelayerQuoteError("The relayer's quote expired while quoting 1Click.", true);
  }
  if (!q.depositAddress) throw new Error("1Click returned no deposit address.");
  // Nothing is withdrawn at a rate below the one the user agreed to. The quote waits for a
  // better rate or for the user to accept this one.
  // Checked on 1Click's guaranteed minimum, not its quoted amount: the swap may settle anywhere
  // down to that minimum.
  const floor = t.facts.minZecPerBnb ? BigInt(t.facts.minZecPerBnb) : 0n;
  if (floor > 0n && q.minAmountOut < minOutAt(swapIn, floor)) {
    throw new RateBelowFloor(q.amountOut, swapIn, minOutAt(swapIn, floor));
  }

  let next = applyEvent(t, "quote_accepted", Date.now(), {
    unset: ["lowQuoteOut", "lowQuoteIn"],
    facts: {
      oneTimeBscAddress: key.address,
      oneClickDepositAddress: q.depositAddress,
      ...(q.deadline ? { oneClickDeadline: q.deadline } : {}),
      amountOut: q.amountOut.toString(),
      amountIn: swapIn.toString(),
      ...(lands !== undefined ? { withdrawAmount: lands.toString() } : {}),
      relayerFee: prepared.fee.toString(),
      ...(holdAccount ? { holdAccount } : {}),
    },
  });
  await saveTransfer(ctx.vault, next);

  try {
    const receipt =
      "relayParams" in prepared
        ? await relayUsdtWithdraw(ctx.pool, prepared)
        : await ctx.pool.relayWithdraw(prepared.option);
    if (!receipt.status) throw new Error("The relayed withdrawal reverted.");
    next = applyEvent(next, "withdraw_confirmed", Date.now(), {
      facts: { withdrawTx: receipt.txHash },
    });
    await savePool(ctx.pool, { store: ctx.vault, name: poolVaultName(ctx.owner) });
  } catch (e) {
    // Failed before reaching the relayer (an expired quote, a proof error): nothing went out,
    // so go back through the gate and quote again now.
    if (failedBeforeRelay(e)) {
      next = applyEvent(next, "withdraw_failed", Date.now(), {
        note: `Not sent: ${errorMessage(e)} Quoting again.`,
      });
    }
    // Otherwise a relay error doesn't say whether the transaction went out (a timeout after
    // broadcast looks the same as a refusal). Stay in `withdrawing`: its resume check waits
    // for the note or the money, and only quotes again after the grace period.
  }
  return next;
}
async function forwardAndTrack(
  ctx: OutContext,
  t: OutTransfer,
  save: (
    n: OutTransfer,
    extra?: Omit<Advance<OutTransfer>, "transfer">,
  ) => Promise<Advance<OutTransfer>>,
): Promise<Advance<OutTransfer>> {
  const deposit = t.facts.oneClickDepositAddress;
  if (!deposit) throw new Error("This transfer has no 1Click deposit address.");
  // A recovery of the one-time address was signed: the money is going to the user, not 1Click.
  if (t.facts.sweepTx) {
    throw new Error(
      "A recovery from the one-time address was sent. Check it below before trying again.",
    );
  }

  const key = await loadOneTimeKey(ctx.vault, t.id);
  if (!key) throw new Error("The one-time key for this transfer is missing from the vault.");
  const { forwardTx, forwardRawTx } = t.facts;
  const check =
    forwardTx && forwardRawTx
      ? await checkSignedSend(key.address, forwardTx as Hex, forwardRawTx as Hex)
      : NOT_SIGNED;
  switch (resumeSignedSend(check)) {
    case "send": {
      // A forward was signed before and dropped by a node. Another node may have mined it in
      // the meantime: then that one is the forward, and signing again would find the money gone.
      const prior = t.facts.priorForwards ?? [];
      const pinnedNonce = priorNonce(prior);
      if (prior.length) {
        const landed = await landedPriorForward(prior);
        if (landed) {
          if (landed.deposit.toLowerCase() !== deposit.toLowerCase()) {
            const moved: OutTransfer = {
              ...t,
              facts: { ...t.facts, forwardTx: landed.hash, oneClickDepositAddress: landed.deposit },
              updatedAt: Date.now(),
            };
            return save(moved, {
              waitMs: SECOND,
              detail: "An earlier forward landed; following it",
            });
          }
          break;
        }
        if (pinnedNonce !== undefined) {
          const used = await publicClient.getTransactionCount({
            address: key.address,
            blockTag: "latest",
          });
          // The nonce is taken but no saved forward shows a receipt yet: a node that is
          // behind. Wait for it rather than sign bytes that can never land.
          if (used > pinnedNonce) {
            return { transfer: t, waitMs: 15 * SECOND, detail: "Checking an earlier forward" };
          }
        }
      }
      // The quote is EXACT_INPUT for `amountIn`; send exactly that, never a recomputed amount,
      // or 1Click sees an incomplete deposit and refunds. Gas comes out of what is left over.
      const value = BigInt(t.facts.amountIn ?? "0");
      if (value <= 0n) throw new Error("This transfer has no quoted amount to forward.");
      const usdt = t.facts.payToken === "USDT";
      // USDT goes as a token transfer; its gas is the BNB the relayer topped the address up with.
      const call = usdt ? usdtTransfer(deposit as Address, value) : undefined;
      const [balance, tokenBalance, gasPrice] = await Promise.all([
        publicClient.getBalance({ address: key.address }),
        usdt ? usdtBalance(key.address) : Promise.resolve(0n),
        publicClient.getGasPrice(),
      ]);
      if ((usdt ? tokenBalance : balance) === 0n) {
        return { transfer: t, waitMs: 15 * SECOND, detail: "Waiting for the withdrawal to arrive" };
      }
      if (usdt && tokenBalance < value) {
        throw new Error("The one-time address holds less USDT than the quote; recover it below.");
      }
      const gas = call ? USDT_TRANSFER_GAS : 21_000n;
      // A withdrawal for another amount landed (a quote taken again while the first relay was
      // still pending, say): the quote is EXACT_INPUT, so a forward of the quoted amount could
      // never go, or would leave money behind. Quote again for what is there, less gas.
      let requoteFor: bigint | null = null;
      if (!usdt && prior.length === 0) {
        const reserve = await transferGasReserve();
        const actual = balance - reserve;
        const expected = t.facts.withdrawAmount;
        const short = balance < value + gasPrice * gas;
        const other = expected !== undefined && balance !== BigInt(expected);
        if (actual > 0n && other && (short || actual > value + reserve)) requoteFor = actual;
      }
      if (requoteFor === null && balance < (usdt ? 0n : value) + gasPrice * gas) {
        // Gas rose so far since the quote that the left-over no longer pays for the forward.
        // After 6 hours, stop waiting: the transfer fails with the money still on the one-time
        // address, where Try again or Recover takes over.
        const landedAt =
          [...t.history].reverse().find((h) => h.event === "withdraw_confirmed")?.at ?? t.updatedAt;
        if (Date.now() - landedAt > GAS_WAIT_LIMIT_MS) {
          throw new Error(
            `Gas stayed too high for 6 hours to forward the ${usdt ? "USDT" : "BNB"}. It is still on the one-time address: try again, or recover it.`,
          );
        }
        return {
          transfer: t,
          waitMs: MINUTE,
          detail: usdt
            ? "The one-time address lacks BNB for gas; waiting for gas to fall"
            : "Gas is above what the quote left for it; waiting for it to fall",
        };
      }
      // A deposit address past (or close to) its deadline would refund; quote again first,
      // with the same one-time key, for the same amount.
      const deadline = t.facts.oneClickDeadline ? Date.parse(t.facts.oneClickDeadline) : NaN;
      const expired =
        !Number.isFinite(deadline) || deadline - Date.now() < FORWARD_MIN_QUOTE_LIFE_MS;
      if (requoteFor !== null || expired) {
        try {
          return save(
            await requoteForward(
              t,
              key,
              requoteFor ?? value,
              requoteFor !== null
                ? "The one-time address holds another amount than quoted."
                : "The first quote expired.",
            ),
            {
              waitMs: SECOND,
              detail:
                requoteFor !== null
                  ? "Quoted again for the amount on the one-time address"
                  : "Quote expired before the forward; quoted again",
            },
          );
        } catch (e) {
          if (!(e instanceof RateBelowFloor)) throw e;
          const low = {
            ...t,
            facts: {
              ...t.facts,
              lowQuoteOut: e.amountOut.toString(),
              lowQuoteIn: e.swapIn.toString(),
            },
            updatedAt: Date.now(),
          };
          return save(low, {
            waitMs: 15 * MINUTE,
            detail: `1Click now offers ${fmtZec(e.amountOut.toString(), 4)} ZEC, below your floor of ${fmtZec(e.minOut.toString(), 4)}. Waiting for a better rate or your OK.`,
          });
        }
      }
      // Sign, save, then send: a reload after this point finds the bytes and the hash.
      // At the price just checked against the balance, so the forward pays for itself.
      const signed = call
        ? await signTransfer(key, call.token, 0n, call.data, {
            gasPrice,
            gas,
            ...(pinnedNonce === undefined ? {} : { nonce: pinnedNonce }),
          })
        : await signTransfer(key, deposit as Address, value, undefined, {
            gasPrice,
            ...(pinnedNonce === undefined ? {} : { nonce: pinnedNonce }),
          });
      const recorded: OutTransfer = {
        ...t,
        facts: { ...t.facts, forwardTx: signed.hash, forwardRawTx: signed.raw },
        updatedAt: Date.now(),
      };
      await saveTransfer(ctx.vault, recorded);
      await broadcast(signed.raw);
      await submitDepositTx(signed.hash, deposit).catch(() => undefined);
      return { transfer: recorded, waitMs: 15 * SECOND, detail: "Forwarded to 1Click" };
    }
    case "rebroadcast": {
      if ((await rebroadcast(forwardRawTx as Hex)) === "dropped") {
        // The nonce is unused, so the next pass signs again with it; only one can land. The
        // dropped one is remembered in case another node mines it after all.
        const facts = {
          ...t.facts,
          priorForwards: [
            ...(t.facts.priorForwards ?? []),
            `${forwardTx ?? ""}|${deposit}|${rawNonce(forwardRawTx as Hex) ?? ""}`,
          ],
        };
        delete facts.forwardTx;
        delete facts.forwardRawTx;
        const cleared: OutTransfer = { ...t, facts, updatedAt: Date.now() };
        await saveTransfer(ctx.vault, cleared);
        return { transfer: cleared, waitMs: SECOND, detail: "Signing the forward again" };
      }
      await submitDepositTx(forwardTx as string, deposit).catch(() => undefined);
      return { transfer: t, waitMs: 15 * SECOND, detail: "Sent the forward again" };
    }
    case "wait":
      return { transfer: t, waitMs: 15 * SECOND, detail: "Forward pending on BNB Chain" };
    case "reverted":
      throw new Error(
        `The forward to 1Click reverted; the ${t.facts.payToken ?? "BNB"} is still on the one-time address.`,
      );
    case "track":
      break;
    case "replaced": {
      // Another transaction took the nonce: an earlier forward that a node mined after all.
      // Its deposit address is the one 1Click is paying from.
      const landed = await landedPriorForward(t.facts.priorForwards ?? []);
      if (landed && landed.deposit.toLowerCase() !== deposit.toLowerCase()) {
        const moved: OutTransfer = {
          ...t,
          facts: { ...t.facts, forwardTx: landed.hash, oneClickDepositAddress: landed.deposit },
          updatedAt: Date.now(),
        };
        return save(moved, { waitMs: SECOND, detail: "An earlier forward landed; following it" });
      }
      break;
    }
  }

  const { status, amountOut, payoutTxHash, confidentiality } = await getStatus(deposit);
  // What 1Click says it ran, kept for the receipt: its quote signature doesn't cover this.
  const said = confidentiality ? { swapConfidentiality: confidentiality } : {};
  switch (swapOutcome(status)) {
    case "success": {
      if (t.facts.holdAccount) {
        const held = amountOut ?? BigInt(t.facts.amountOut ?? "0");
        const now = Date.now();
        // A large hold is released in parts of random size at random times (split release).
        const parts = planPayoutParts(now, held, secureRandom01);
        const first = parts[0]?.at ?? pickPayoutAt(now, secureRandom01());
        return save(
          applyEvent(t, "swap_to_hold", now, {
            facts: {
              ...said,
              holdAmount: held.toString(),
              payoutAt: first,
              ...(parts.length > 1 ? { payoutParts: parts } : {}),
            },
          }),
        );
      }
      const zcashTx = payoutTxHash;
      return save(
        applyEvent(t, "swap_succeeded", Date.now(), {
          facts: { ...said, ...(zcashTx ? { zcashTx } : {}) },
        }),
      );
    }
    case "refunded":
      return save(
        applyEvent(t, "swap_refunded", Date.now(), {
          note: "1Click refunded the one-time address.",
        }),
      );
    case "failed":
      // 1Click refunds a failed swap to the one-time address; the failed transfer offers to
      // recover it from there (and a retry checks 1Click again).
      return save(
        applyEvent(t, "fail", Date.now(), {
          facts: { oneClickFailed: true },
          error: `1Click reported ${status}. Any refund lands on the one-time address; recover it below.`,
        }),
      );
    default:
      return {
        transfer: t,
        waitMs: 15 * SECOND,
        detail: `1Click: ${status.toLowerCase().replaceAll("_", " ")}`,
      };
  }
}

/**
 * Gas limit for the USDT transfer into 1Click: BSC-USD's transfer uses about 35,000 to a fresh
 * holder; the relayer's top-up covers several times this at today's price.
 */
const USDT_TRANSFER_GAS = 60_000n;

/** A deposit address must have at least this long left when the forward is signed. */
const FORWARD_MIN_QUOTE_LIFE_MS = 5 * MINUTE;

/**
 * A fresh quote for a forward whose deposit address expired (the tab was closed when the
 * withdrawal landed, say). Same amount, recipient, refund address and hold account.
 */
/** The nonce of the latest dropped forward ("hash|deposit|nonce"), which a re-sign keeps. */
export function priorNonce(prior: readonly string[]): number | undefined {
  const last = prior.at(-1)?.split("|")[2];
  if (!last || !/^\d+$/.test(last)) return undefined;
  return Number(last);
}

/** The earlier forward that was mined, if any. */
async function landedPriorForward(
  prior: readonly string[],
): Promise<{ hash: Hex; deposit: string } | null> {
  for (const entry of prior) {
    const [hash, deposit] = entry.split("|");
    if (!hash || !deposit) continue;
    const receipt = await publicClient
      .getTransactionReceipt({ hash: hash as Hex })
      .catch(() => null);
    if (receipt?.status === "success") return { hash: hash as Hex, deposit };
  }
  return null;
}

async function requoteForward(
  t: OutTransfer,
  key: OneTimeKey,
  amountWei: bigint,
  why = "The first quote expired.",
): Promise<OutTransfer> {
  const recipient = t.facts.zcashRecipient;
  if (!recipient) throw new Error("This transfer has no Zcash recipient.");
  const q = await getQuote(
    bridgeOutQuote({
      dry: false,
      now: Date.now(),
      amountWei,
      zcashRecipient: recipient,
      refundTo: key.address,
      ...(t.facts.holdAccount ? { hold: { nearAccount: t.facts.holdAccount } } : {}),
      ...(t.facts.payToken === "USDT" ? { origin: "USDT" as const } : {}),
    }),
  );
  if (!q.depositAddress || !q.deadline) throw new Error("1Click returned no deposit address.");
  // The same floor as the first quote: nothing is forwarded at a rate below the one the user
  // agreed to. The funds wait on the one-time address for a better rate or the user's OK.
  const floor = t.facts.minZecPerBnb ? BigInt(t.facts.minZecPerBnb) : 0n;
  if (floor > 0n && q.minAmountOut < minOutAt(amountWei, floor)) {
    throw new RateBelowFloor(q.amountOut, amountWei, minOutAt(amountWei, floor));
  }
  const facts = { ...t.facts };
  delete facts.lowQuoteOut;
  delete facts.lowQuoteIn;
  return {
    ...t,
    facts: {
      ...facts,
      oneClickDepositAddress: q.depositAddress,
      oneClickDeadline: q.deadline,
      amountOut: q.amountOut.toString(),
      amountIn: amountWei.toString(),
    },
    history: [...t.history, { step: t.step, at: Date.now(), event: "requoted", note: why }],
    updatedAt: Date.now(),
  };
}

/**
 * Leg B of the hold: quote a payout from the Confidential Intents account to the user's Zcash
 * address, have 1Click build the intent that funds it, check that intent does only that,
 * then sign it with the one-time key and submit it.
 */
/** How long a forward waits for gas to fall before the transfer fails for the user to act. */
const GAS_WAIT_LIMIT_MS = 6 * 60 * MINUTE;

export { HOLD_OUT_FLOOR_BPS, holdOutFloor };

async function payOutHold(
  ctx: OutContext,
  t: OutTransfer,
  key: OneTimeKey,
  amount: bigint,
): Promise<OutTransfer> {
  const { holdAccount: account, zcashRecipient } = t.facts;
  if (!account || !zcashRecipient) {
    throw new Error("This transfer is missing its hold account or recipient.");
  }
  const attempts = t.facts.payoutAttempts ?? 0;
  let pending: OutTransfer = t;
  const sent = await sendHeldZec({
    key,
    account,
    amount,
    attempts,
    // The wait for a better rate counts from the release's first try, not from a refund.
    minOut: holdFloorApplies(t.facts.holdSince ?? t.facts.payoutAt)
      ? holdOutFloor(amount)
      : holdOutFloor(amount, HOLD_LATE_FLOOR_BPS),
    quote: holdPayoutQuote({
      dry: false,
      now: Date.now(),
      amountZec: amount,
      account,
      zcashRecipient,
    }),
    // Record the payout before submitting, so a reload finds it instead of paying twice.
    onQuoted: async (depositAddress, deadline, quotedOut) => {
      pending = {
        ...t,
        facts: {
          ...t.facts,
          payoutDepositAddress: depositAddress,
          payoutQuotedAt: Date.now(),
          payoutQuotedOut: quotedOut.toString(),
          ...(deadline ? { payoutQuoteDeadline: deadline } : {}),
        },
        updatedAt: Date.now(),
      };
      delete pending.facts.payoutIntentHash;
      if (!deadline) delete pending.facts.payoutQuoteDeadline;
      await saveTransfer(ctx.vault, pending);
    },
  });
  // With a split release, amountOut is what all parts deliver: the paid parts plus this one.
  const paidBefore = (t.facts.payoutsDone ?? []).reduce((a, p) => a + BigInt(p.amountOut), 0n);
  return applyEvent(pending, "payout_sent", Date.now(), {
    facts: {
      payoutDepositAddress: sent.depositAddress,
      payoutIntentHash: sent.intentHash,
      payoutAttempts: attempts + 1,
      amountOut: (paidBefore + sent.amountOut).toString(),
    },
  });
}

/** "part 2 of 3, " for a split release still under way; empty for a single payout. */
function partLabel(f: OutTransfer["facts"]): string {
  const left = f.payoutParts?.length ?? 0;
  if (left === 0) return "payout ";
  const done = f.payoutsDone?.length ?? 0;
  return `part ${String(done + 1)} of ${String(done + left)} `;
}

async function trackPayout(
  t: OutTransfer,
  save: (
    n: OutTransfer,
    extra?: Omit<Advance<OutTransfer>, "transfer">,
  ) => Promise<Advance<OutTransfer>>,
): Promise<Advance<OutTransfer>> {
  const deposit = t.facts.payoutDepositAddress;
  if (!deposit) throw new Error("This transfer has no payout deposit address.");
  const { status, payoutTxHash: zcashTx, amountOut: settledOut } = await getStatus(deposit);
  switch (swapOutcome(status)) {
    case "success": {
      const parts = t.facts.payoutParts ?? [];
      const before = (t.facts.payoutsDone ?? []).reduce((a, p) => a + BigInt(p.amountOut), 0n);
      // What this payout delivered: 1Click's settled amount when it reports one, else its quote.
      const quoted = t.facts.payoutQuotedOut;
      const partOut =
        settledOut ??
        (quoted !== undefined ? BigInt(quoted) : BigInt(t.facts.amountOut ?? "0") - before);
      const amountOut = (before + partOut).toString();
      if (parts.length > 1) {
        // A part of a split release landed. Record it, then wait for the next part's time.
        const now = Date.now();
        const rest = parts.slice(1);
        const part: PaidPart = {
          depositAddress: deposit,
          amountOut: partOut.toString(),
          ...(zcashTx ? { zcashTx } : {}),
        };
        return save(
          applyEvent(t, "payout_part_paid", now, {
            facts: {
              amountOut,
              payoutParts: rest,
              payoutsDone: [...(t.facts.payoutsDone ?? []), part],
              payoutAt: Math.max(rest[0]?.at ?? now, now + PART_GAP_MS),
            },
            unset: [
              "payoutDepositAddress",
              "payoutIntentHash",
              "payoutQuotedAt",
              "payoutQuoteDeadline",
              "payoutQuotedOut",
              "payoutAttempts",
              // The next part is a release of its own; its wait for a rate starts afresh.
              "holdSince",
            ],
            note: `Part ${String((t.facts.payoutsDone?.length ?? 0) + 1)} paid; ${String(rest.length)} to go.`,
          }),
          { waitMs: 15 * SECOND },
        );
      }
      // The last part of a split release joins the paid parts, so they list every payout.
      const done = t.facts.payoutsDone;
      const last: PaidPart = {
        depositAddress: deposit,
        amountOut: partOut.toString(),
        ...(zcashTx ? { zcashTx } : {}),
      };
      return save(
        applyEvent(t, "payout_succeeded", Date.now(), {
          facts: {
            amountOut,
            ...(zcashTx ? { zcashTx } : {}),
            ...(done ? { payoutsDone: [...done, last] } : {}),
          },
          unset: ["payoutParts"],
        }),
      );
    }
    case "refunded":
    case "failed":
      // Refunds go back to the private account, so the payout can be tried again shortly.
      return save(
        applyEvent(t, "payout_refunded", Date.now(), {
          facts: {
            payoutAt: Date.now() + 2 * MINUTE,
            holdSince: t.facts.holdSince ?? t.facts.payoutAt ?? Date.now(),
          },
          note: `1Click reported ${status} for the payout; the ZEC stays in the private account.`,
        }),
      );
    default:
      return {
        transfer: t,
        waitMs: 15 * SECOND,
        detail: `Payout: ${status.toLowerCase().replaceAll("_", " ")}`,
      };
  }
}

/**
 * Takes the deposit back to the wallet that made it (the pool's ragequit): after the ASP
 * declines it, or whenever the user would rather not wait. Public: it links the two.
 */
export function ragequitOut(ctx: OutContext, t: OutTransfer): Promise<OutTransfer> {
  return pooled(ctx, () => ragequitOutLocked(ctx, t));
}

async function ragequitOutLocked(ctx: OutContext, given: OutTransfer): Promise<OutTransfer> {
  // The background runner may have moved the transfer on since the page read it.
  const fresh = ((await loadTransfer(ctx.vault, given.id)) as OutTransfer | undefined) ?? given;
  const deposited = fresh.facts.noteCommitment;
  if (!deposited) throw new Error("This transfer has no note.");
  if (fresh.facts.splitOf)
    throw new Error("Take the rest back from the split transfer, not a part.");
  // A transfer that failed where it could be taken back (a split part-way, a quote that
  // couldn't be had) goes back to that step first; one waiting for a quote goes back to the
  // gate, since nothing was withdrawn.
  let t = toStopStep(fresh);
  // Only from a step that may ragequit: checked before anything is sent.
  nextStep("out", t.step, "ragequit_sent");
  // Ragequit proves the deposit secret; make sure discovery hasn't left the note without it.
  await ctx.pool.discoverNotes();
  // An earlier take-back whose answer was lost: record it if it landed, wait if it may still.
  const earlier = t.facts.ragequitStartedAt;
  if (earlier !== undefined) {
    const c = t.facts.ragequitNote ?? deposited;
    if ((await findNote(ctx.pool, c))?.status === "EXITED") {
      const done = takenBack(t);
      await saveTransfer(ctx.vault, done);
      return done;
    }
    if (Date.now() - earlier < RAGEQUIT_GRACE_MS) {
      throw new Error("A take-back is already on its way. Check it again shortly.");
    }
  }
  let commitment = deposited;
  if (t.step === "splitting") {
    // A part waiting for its quote is taken back first; one leaving the pool is waited for.
    t = await takeBackWaitingParts(ctx, t);
    // The rest of a split is the change note its last part left, not the deposit's own note.
    const rest = currentSplitNote(await poolNotes(ctx.pool), t);
    if (!rest) throw new Error("No rest of this deposit is left in the pool.");
    commitment = rest.commitment;
  }
  // A ragequit that went through before the page heard back (a reload, a closed tab) shows as
  // an exited note: record it instead of sending one that would revert.
  if ((await findNote(ctx.pool, commitment))?.status === "EXITED") {
    const done = takenBack(t);
    await saveTransfer(ctx.vault, done);
    return done;
  }
  const record = await loadDepositRecord(ctx.vault, t.id);
  if (record) await restoreDepositSecret(ctx.pool, record.pendingNote);
  // Marked before the wallet sends it, so a reload finds the take-back instead of quoting,
  // withdrawing or sending a second one.
  const marked: OutTransfer = {
    ...t,
    facts: { ...t.facts, ragequitStartedAt: Date.now(), ragequitNote: commitment },
    updatedAt: Date.now(),
  };
  await saveTransfer(ctx.vault, marked);
  const unmark = () => saveTransfer(ctx.vault, withoutRagequitMark(marked));
  let receipt;
  try {
    receipt = await ctx.pool.rageQuit({ commitment: commitment as Hex });
  } catch (e) {
    // Declined in the wallet: nothing was sent. Any other error may come after the send, so
    // the mark stays and the runner settles it from the note.
    if (declined(e)) await unmark();
    throw e;
  }
  if (!receipt.status) {
    // Nothing left the pool; the note can still be ragequit, so stay where we are.
    await unmark();
    throw new Error(`The ragequit reverted (${receipt.txHash}). The note is untouched; try again.`);
  }
  const next = takenBack(withoutRagequitMark(marked), receipt.txHash);
  await saveTransfer(ctx.vault, next);
  return next;
}

/** Steps a take-back is sent from, where the runner settles one whose answer was lost. */
const RAGEQUIT_FROM: readonly OutTransfer["step"][] = [
  "awaiting_asp",
  "gated",
  "splitting",
  "rejected",
];

/** How long a take-back handed to the wallet may take to show as exited before it is let go. */
const RAGEQUIT_GRACE_MS = 30 * MINUTE;

function withoutRagequitMark(t: OutTransfer): OutTransfer {
  const facts = { ...t.facts };
  delete facts.ragequitStartedAt;
  delete facts.ragequitNote;
  return { ...t, facts, updatedAt: Date.now() };
}

/** Records the deposit as taken back to the wallet it came from. */
function takenBack(t: OutTransfer, txHash?: string): OutTransfer {
  const sent = applyEvent(t, "ragequit_sent", Date.now(), {
    ...(txHash ? { facts: { ragequitTx: txHash } } : {}),
    unset: ["ragequitStartedAt", "ragequitNote"],
  });
  return applyEvent(sent, "ragequit_confirmed", Date.now(), {
    ...(txHash ? {} : { note: "The deposit was taken back to the wallet it came from." }),
  });
}

/**
 * Settles a take-back whose result is unknown (a reload, an unclear wallet error): an exited
 * note means it landed; a note still in the pool after the grace means it never will, and the
 * transfer goes on waiting where it was.
 */
async function settleOutRagequit(
  ctx: OutContext,
  t: OutTransfer,
  save: (
    n: OutTransfer,
    extra?: Omit<Advance<OutTransfer>, "transfer">,
  ) => Promise<Advance<OutTransfer>>,
): Promise<Advance<OutTransfer>> {
  const c = t.facts.ragequitNote ?? t.facts.noteCommitment;
  if (!c) return save(withoutRagequitMark(t));
  await refreshPool(ctx);
  const note = await findNote(ctx.pool, c);
  if (note?.status === "EXITED") return save(takenBack(t));
  if (Date.now() - (t.facts.ragequitStartedAt ?? 0) > RAGEQUIT_GRACE_MS) {
    return save(
      {
        ...withoutRagequitMark(t),
        history: [
          ...t.history,
          {
            step: t.step,
            at: Date.now(),
            event: "ragequit_lost",
            note: "The take-back never landed; the deposit is still in the pool.",
          },
        ],
      },
      { waitMs: SECOND },
    );
  }
  return { transfer: t, waitMs: 30 * SECOND, detail: "Waiting for the take-back to land" };
}

/**
 * A finished split leaves a little BNB in the pool, too little for a part. This takes it back
 * to the wallet that deposited it (a ragequit: public, like any take-back). The transfer keeps
 * its step; only the transaction is recorded.
 */
export function takeBackSplitRest(ctx: OutContext, t: OutTransfer): Promise<OutTransfer> {
  return pooled(ctx, () => takeBackSplitRestLocked(ctx, t));
}

async function takeBackSplitRestLocked(ctx: OutContext, given: OutTransfer): Promise<OutTransfer> {
  const t = ((await loadTransfer(ctx.vault, given.id)) as OutTransfer | undefined) ?? given;
  if (
    t.direction !== "out" ||
    !t.facts.splitRest ||
    (t.step !== "split" && t.step !== "withdrawn")
  ) {
    throw new Error("Nothing of this split is left in the pool.");
  }
  if (t.facts.splitRestTx) return t;
  await ctx.pool.discoverNotes();
  const done = (txHash?: string): OutTransfer => {
    const facts = { ...t.facts, ...(txHash ? { splitRestTx: txHash } : {}) };
    delete facts.splitRestStartedAt;
    delete facts.ragequitNote;
    return {
      ...t,
      facts,
      history: [
        ...t.history,
        { step: t.step, at: Date.now(), event: "split_rest", note: "The rest was taken back." },
      ],
      updatedAt: Date.now(),
    };
  };
  const earlier = t.facts.splitRestStartedAt;
  if (earlier !== undefined && t.facts.ragequitNote) {
    if ((await findNote(ctx.pool, t.facts.ragequitNote))?.status === "EXITED") {
      const next = done();
      await saveTransfer(ctx.vault, next);
      return next;
    }
    if (Date.now() - earlier < RAGEQUIT_GRACE_MS) {
      throw new Error("The take-back is already on its way. Check it again shortly.");
    }
  }
  const rest = currentSplitNote(await poolNotes(ctx.pool), t);
  if (!rest) throw new Error("Nothing of this split is left in the pool.");
  const record = await loadDepositRecord(ctx.vault, t.id);
  if (record) await restoreDepositSecret(ctx.pool, record.pendingNote);
  const marked: OutTransfer = {
    ...t,
    facts: { ...t.facts, splitRestStartedAt: Date.now(), ragequitNote: rest.commitment },
    updatedAt: Date.now(),
  };
  await saveTransfer(ctx.vault, marked);
  const unmark = () => {
    const facts = { ...marked.facts };
    delete facts.splitRestStartedAt;
    delete facts.ragequitNote;
    return saveTransfer(ctx.vault, { ...marked, facts, updatedAt: Date.now() });
  };
  let receipt;
  try {
    receipt = await ctx.pool.rageQuit({ commitment: rest.commitment as Hex });
  } catch (e) {
    if (declined(e)) await unmark();
    throw e;
  }
  if (!receipt.status) {
    await unmark();
    throw new Error(`The take-back reverted (${receipt.txHash}). Nothing moved; try again.`);
  }
  const next = done(receipt.txHash);
  await saveTransfer(ctx.vault, next);
  return next;
}

/**
 * Stops a bridge out and withdraws the BNB privately to a wallet the user names: the relayer
 * pays it out of the pool, so nothing on-chain links that wallet to the deposit except
 * timing. Needs the ASP's approval (only the depositing wallet can take an unapproved note
 * back, by ragequit). Refused while the anonymity gate is closed unless `force`, because a
 * withdrawal soon after the deposit is easy to pair with it.
 *
 * Like the private exit of a bridge in, the transfer moves to `exiting` before the relay,
 * so a reload or an unclear relayer error leaves it there for the runner to settle.
 */
export function withdrawOutTo(
  ctx: OutContext,
  t: OutTransfer,
  to: string,
  opts: { force?: boolean } = {},
): Promise<OutTransfer> {
  return pooled(ctx, () => withdrawOutToLocked(ctx, t, to, opts));
}

async function withdrawOutToLocked(
  ctx: OutContext,
  given: OutTransfer,
  to: string,
  opts: { force?: boolean },
): Promise<OutTransfer> {
  // The background runner may have moved the transfer on since the page read it.
  const fresh = ((await loadTransfer(ctx.vault, given.id)) as OutTransfer | undefined) ?? given;
  const deposited = fresh.facts.noteCommitment;
  if (!deposited) throw new Error("This transfer has no note.");
  if (fresh.facts.splitOf)
    throw new Error("Withdraw the rest from the split transfer, not a part.");
  if (
    fresh.facts.ragequitStartedAt !== undefined &&
    Date.now() - fresh.facts.ragequitStartedAt < RAGEQUIT_GRACE_MS
  ) {
    throw new Error("A take-back is on its way. Check it again shortly.");
  }
  // A failure where it could stop is resumed first; a wait for a quote goes back to the gate.
  let t = toStopStep(fresh);
  const splitting = t.step === "splitting";
  if (t.step !== "gated" && t.step !== "awaiting_asp" && !splitting) {
    throw new Error("This transfer can't be withdrawn to a wallet at this step.");
  }
  const transfers = await loadTransfers(ctx.vault);
  if (splitting && splitPartsOf(t, transfers).some((p) => partOnPool(p) && !partWaiting(p))) {
    throw new Error("A part is leaving the pool right now. Try again once it has left.");
  }
  const check = checkExitRecipient(to, exitKnown(transfers, ctx.owner));
  if (!check.ok) throw new Error(check.reason);
  const recipient = getAddress(to);
  const code = await publicClient.getCode({ address: recipient });
  if (code && code !== "0x" && !isDelegatedEoaCode(code)) {
    throw new Error("That address is a contract. Withdraw to a plain wallet address.");
  }

  await ctx.pool.discoverNotes();
  const record = await loadDepositRecord(ctx.vault, t.id);
  if (record && (await restoreDepositSecret(ctx.pool, record.pendingNote))) {
    await savePool(ctx.pool, { store: ctx.vault, name: poolVaultName(ctx.owner) });
  }
  // A part waiting for its quote holds the rest; take it back first.
  if (splitting) t = await takeBackWaitingParts(ctx, t);
  // Once parts have left, what is left is the change note of the last one.
  const note = splitting
    ? currentSplitNote(await poolNotes(ctx.pool), t)
    : await findNote(ctx.pool, deposited);
  if (splitting && !note) throw new Error("Nothing of this deposit is left in the pool.");
  const commitment = note?.commitment ?? deposited;
  if (note?.status === "REJECTED") {
    if (splitting) {
      throw new Error("The ASP withdrew its approval; what is left can't leave privately.");
    }
    await saveTransfer(ctx.vault, applyEvent(t, "asp_rejected", Date.now()));
    throw new Error(
      "The ASP declined this deposit. Take it back to the wallet you deposited from.",
    );
  }
  if (note?.status !== "ACTIVE") {
    throw new Error(
      "The ASP hasn't approved this deposit yet. Until it does, only the wallet you deposited from can take it back.",
    );
  }
  let cur = t.step === "awaiting_asp" ? applyEvent(t, "asp_approved", Date.now()) : t;

  const gate = await gateFor(deposited, transfers, waitRuleOf(t.facts));
  if (!opts.force && !splitting && !gate?.ready) {
    throw new Error("Few deposits have come in since yours. Confirm to withdraw anyway.");
  }

  // A USDT note pays the wallet USDT: the router unwraps the shares on the way out.
  const usdt = t.facts.payToken === "USDT";
  const prepared = usdt
    ? await prepareRelayedUsdtWithdraw(ctx.pool, note, recipient, {
        minLifeMs: MIN_QUOTE_LIFE_TO_RELAY_MS,
        extraGas: false,
      })
    : await prepareRelayedWithdraw(ctx.pool, note, recipient, MIN_QUOTE_LIFE_TO_RELAY_MS);
  cur = applyEvent(cur, "exit_sent", Date.now(), {
    facts: {
      exitStartedAt: Date.now(),
      exitRecipient: recipient,
      // The user chose their wallet over the swap: if this withdrawal doesn't go out, the
      // transfer waits for them instead of swapping to ZEC.
      quoteStopped: true,
      ...(splitting ? { splitNote: commitment } : {}),
      relayerFee: prepared.fee.toString(),
      ...("relayParams" in prepared
        ? { exitToken: "USDT" as const, exitMinOut: prepared.minUsdtOut.toString() }
        : {}),
      ...(gate
        ? { laterDepositsAtSpend: gate.laterDeposits, ageAtSpendSeconds: gate.ageSeconds }
        : {}),
    },
  });
  await saveTransfer(ctx.vault, cur);
  let receipt;
  try {
    receipt =
      "relayParams" in prepared
        ? await relayUsdtWithdraw(ctx.pool, prepared)
        : await ctx.pool.relayWithdraw(prepared.option);
  } catch (e) {
    // Certainly not sent: back to waiting, so it can simply be tried again. Any other error
    // leaves the transfer in `exiting` for the runner to settle.
    if (failedBeforeRelay(e)) await saveTransfer(ctx.vault, outExitFailed(cur, errorMessage(e)));
    throw e;
  }
  if (!receipt.status) {
    await saveTransfer(ctx.vault, outExitFailed(cur, "The relayed withdrawal reverted."));
    throw new Error("The relayed withdrawal reverted. The deposit is untouched; try again.");
  }
  await savePool(ctx.pool, { store: ctx.vault, name: poolVaultName(ctx.owner) });
  const done = applyEvent(cur, "exit_confirmed", Date.now(), {
    facts: { exitTx: receipt.txHash, exitedAt: Date.now() },
  });
  await saveTransfer(ctx.vault, done);
  return done;
}

/**
 * A withdrawal to a wallet that didn't go out: back to waiting, stopped, so nothing is swapped
 * against the user's choice. One that certainly spent nothing drops its in-flight mark; one
 * given up on after the grace keeps it (`exitStartedAt`), so a late landing is still found.
 */
function outExitFailed(t: OutTransfer, error: string, mayLand = false): OutTransfer {
  return applyEvent(t, "exit_failed", Date.now(), {
    error,
    facts: { quoteStopped: true },
    unset: mayLand ? ["exitToken", "exitMinOut"] : ["exitStartedAt", "exitToken", "exitMinOut"],
  });
}

/**
 * How long a withdrawal to a wallet may take to show before the transfer goes back to waiting.
 * Longer than the swap's: nothing waits on it, and one found later is still recorded.
 */
export const EXIT_GRACE_MS = 30 * MINUTE;

/** A withdrawal to a wallet was given up on and might still land. */
function exitMayHaveLanded(t: OutTransfer): boolean {
  return (
    t.facts.exitStartedAt !== undefined &&
    Boolean(t.facts.exitRecipient) &&
    !t.facts.splitPlan &&
    !t.facts.forwardTx
  );
}

/**
 * Whether a spent note was spent by a withdrawal to the user's wallet given up on earlier:
 * one was, and the one-time address doesn't hold what a withdrawal there would have paid.
 */
async function exitLandedLate(t: OutTransfer): Promise<boolean> {
  if (!exitMayHaveLanded(t)) return false;
  const addr = t.facts.oneTimeBscAddress as Address | undefined;
  const expected = BigInt(t.facts.amountIn ?? "0");
  if (addr && expected > 0n) {
    const there =
      t.facts.payToken === "USDT"
        ? await usdtBalance(addr)
        : await publicClient.getBalance({ address: addr });
    if (there >= expected) return false;
  }
  return true;
}

/** Records a withdrawal to the user's wallet that landed after it was given up on. */
function lateExit(t: OutTransfer): OutTransfer {
  const now = Date.now();
  const sent = applyEvent(t, "exit_sent", now, {
    unset: ["lowQuoteOut", "lowQuoteIn"],
  });
  return applyEvent(sent, "exit_confirmed", now, {
    facts: { exitedAt: now },
    note: "The withdrawal to your wallet landed after all.",
  });
}

/**
 * Settles a withdrawal to a wallet whose relay result is unknown: a spent note means it
 * landed; an unspent note past the grace window means it never will.
 */
async function settleOutExit(
  ctx: OutContext,
  t: OutTransfer,
): Promise<[OutTransfer, Omit<Advance<OutTransfer>, "transfer">?]> {
  // A split's exit spends the change note it named; the deposit's own note is long spent.
  const exited = t.facts.splitPlan ? t.facts.splitNote : t.facts.noteCommitment;
  if (!exited) return [t];
  await ctx.pool.discoverNotes();
  const note = await findNote(ctx.pool, exited);
  if (note?.status === "SPENT") {
    await savePool(ctx.pool, { store: ctx.vault, name: poolVaultName(ctx.owner) });
    return [applyEvent(t, "exit_confirmed", Date.now(), { facts: { exitedAt: Date.now() } })];
  }
  const started = t.facts.exitStartedAt ?? t.updatedAt;
  if (Date.now() - started > EXIT_GRACE_MS) {
    return [
      outExitFailed(
        t,
        "The withdrawal didn't land in 30 minutes, so the deposit waits in the pool. Withdraw it, take it back, or quote again.",
        true,
      ),
    ];
  }
  return [t, { waitMs: 30 * SECOND, detail: "Waiting for the relayed withdrawal" }];
}
