import {
  applyEvent,
  checkExitRecipient,
  bridgeInQuote,
  confidentialAccountId,
  holdReleaseQuote,
  privateDepositQuote,
  pickPayoutAt,
  pickReleaseDelaySeconds,
  releaseWaitSeconds,
  resumeSignedSend,
  createTransfer,
  shieldedRefundAddress,
  orchardRefundAddress,
  newTransferId,
  swapOutcome,
  zatsToZecString,
  parseAmount,
  ZEC_DECIMALS,
  encodePayLink,
  PAY_LINK_MAX_WEI,
  type InTransfer,
  canAutoRetry,
  clampWaitDeposits,
  releaseWindowOf,
  WAIT_DEPOSITS,
  waitRuleOf,
  isTerminal,
  nextStep,
  READ_ONLY_STEPS,
} from "@underpass/core";
import { formatEther, getAddress, hexToBigInt, type Address, type Hex } from "viem";
import { swapLimitWei } from "../relayer-details";
import { findDeposit, loadPoolActivity } from "../asp";
import { exitKnown, exitNote, gateFor, trackExit } from "./exit";
import { cancelled, payGroup } from "./group";
import {
  HoldBelowFloor,
  holdFloorApplies,
  holdLateFloor,
  IN_FLIGHT,
  payoutMaySettle,
  secureRandom01,
  sendHeldZec,
} from "./hold";
import { readHeldZec } from "../confidential";
import { env } from "../env";
import {
  loadDepositRecord,
  prepareDeposit,
  recordDepositSent,
  restoreDepositSecret,
  settleDeposit,
  type DepositRecord,
} from "../deposit";
import { deriveOneTimeProtocolKeys, newOneTimeKey, type OneTimeKey } from "../keys";
import { duration } from "../format";
import { network } from "../network";
import { getQuote, getStatus, OneClickError, submitDepositTx } from "../oneclick";
import { findNote, openPool, poolNotes, savePool, type PoolSession } from "../pools";
import {
  loadOneTimeKey,
  loadTransfer,
  loadTransfers,
  saveOneTimeKey,
  saveTransfer,
} from "../transfers";
import type { Vault } from "../vault";
import { withTransferLock } from "../locks";
import {
  MINUTE,
  NOT_SIGNED,
  SECOND,
  broadcast,
  checkSignedSend,
  errorMessage,
  zcashCertainlyNotSent,
  zcashErrorText,
  rawNonce,
  rebroadcast,
  signTransfer,
  oneTimeWallet,
  poolGasReserve,
  publicClient,
  type Advance,
  readRetryDelay,
  transientNetworkError,
  withReadBackoff,
} from "./common";

/** The slice of the Zcash wallet bridge in needs; the NoirWallet adapter provides it. */
export type ZcashSender = {
  shieldedAddress: string | null;
  transparentAddress: string | null;
  /** The wallet's spendable shielded ZEC as a decimal string, when it reports one. */
  shieldedBalance?: string | null;
  /** The wallet's chain, `zcash:mainnet` or `zcash:testnet`, when it reports one. */
  chainId?: string | null;
  signAndSendTransaction(tx: {
    to: string;
    amount: string;
    fundingSource?: "shielded" | "transparent";
  }): Promise<string>;
};

export type InContext = { vault: Vault };

export const poolName = (id: string) => `pool/in/${id}`;

/**
 * The one-time pool account that receives this transfer's BNB. Its keys come from the
 * one-time key signing the same payload the user's own account uses, so the note is
 * recoverable from the vault alone and is tied to no wallet the user has ever used.
 */
export async function openOneTimePool(vault: Vault, id: string): Promise<PoolSession> {
  // Opening derives keys and imports the account; do it once per transfer per unlocked vault.
  const cacheKey = `${vault.owner.toLowerCase()}:${id}`;
  let session = oneTimePools.get(cacheKey);
  if (!session) {
    session = (async () => {
      const key = await loadOneTimeKey(vault, id);
      if (!key) throw new Error("The one-time key for this transfer is missing from the vault.");
      return openPool({
        owner: key.address,
        keys: await deriveOneTimeProtocolKeys(key, network.bsc.id),
        walletClient: oneTimeWallet(key),
        vault: { store: vault, name: poolName(id) },
      });
    })();
    session.catch(() => oneTimePools.delete(cacheKey));
    oneTimePools.set(cacheKey, session);
  }
  return session;
}

const oneTimePools = new Map<string, Promise<PoolSession>>();

/** Forgets every open one-time pool session; called when the vault locks. */
export function closeOneTimePools(): void {
  oneTimePools.clear();
}

/** Thrown when only the transparent Zcash address can take a refund; the user must agree. */
export class TransparentRefundNeeded extends Error {
  override name = "TransparentRefundNeeded";
  constructor() {
    super(
      "1Click won't refund to your shielded address. A refund would go to your transparent " +
        "address instead, which is public and links your Zcash transfers.",
    );
  }
}

/** Bridge in may hold on the private shard: the same switch as bridge out's hold. */
export const holdInAvailable = env.NEXT_PUBLIC_ENABLE_HOLD;

/** Extra ZEC a held bridge in takes, in basis points, for the rate to move during the hold. */
export const HOLD_IN_MARGIN_BPS = 200n;

export function withHoldMargin(zats: bigint): bigint {
  return zats + (zats * HOLD_IN_MARGIN_BPS + 9_999n) / 10_000n;
}

/** How far below the BNB agreed at the start a held release may land, in basis points. */
export const HOLD_IN_FLOOR_BPS = 300n;

/** The least BNB a held bridge in releases: what the user agreed to, less the tolerance. */
export function holdInFloor(agreedWei: bigint): bigint {
  return agreedWei - (agreedWei * HOLD_IN_FLOOR_BPS) / 10_000n;
}

type Delivery = {
  depositWei: bigint;
  deliverTo?: string;
  fast?: boolean;
  /** How many later deposits it waits for before delivering; one when left out. */
  waitDeposits?: number;
  deliverToken?: "USDT";
};

/** The checked address a note delivers itself to, if the user named one. */
async function checkDelivery(ctx: InContext, input: Delivery): Promise<Address | undefined> {
  if (!input.deliverTo) return undefined;
  const check = checkExitRecipient(
    input.deliverTo,
    exitKnown(await loadTransfers(ctx.vault), ctx.vault.owner),
  );
  if (!check.ok) throw new Error(check.reason);
  if (input.deliverToken === "USDT") {
    const limit = await swapLimitWei();
    if (limit === null) throw new Error("The relayer isn't swapping to USDT right now.");
    if (input.depositWei > limit) {
      throw new Error(`USDT delivery takes up to ${formatEther(limit)} BNB; deliver as BNB.`);
    }
  }
  return getAddress(input.deliverTo);
}

function deliveryFacts(deliverTo: Address | undefined, input: Delivery) {
  const waitDeposits = clampWaitDeposits(input.waitDeposits ?? WAIT_DEPOSITS.start);
  return deliverTo
    ? {
        deliverTo,
        waitDeposits,
        ...(input.fast ? { fastMode: true } : {}),
        releaseDelaySeconds: pickReleaseDelaySeconds(
          secureRandom01(),
          releaseWindowOf({ waitDeposits }),
        ),
        ...(input.deliverToken ? { deliverToken: input.deliverToken } : {}),
      }
    : {};
}

/**
 * A pay link: someone else pays this bridge in. The receiver's device makes the one-time key
 * now and keeps it; the link names only that key's address and the BNB it must receive (the
 * deposit plus pool gas). The payer quotes and pays on their own device, refunds going to
 * their own Zcash address, and this transfer deposits the BNB into the pool once it lands.
 */
export async function createPayLink(
  ctx: InContext,
  input: Delivery & { pocketOf?: string },
): Promise<InTransfer> {
  const min = network.privacyPools?.nativeMinDepositWei ?? 0n;
  if (input.depositWei < min) throw new Error(`The pool takes at least ${formatEther(min)} BNB.`);
  const deliverTo = await checkDelivery(ctx, input);
  const id = newTransferId();
  const key: OneTimeKey = newOneTimeKey();
  const bnbOutWei = input.depositWei + (await poolGasReserve());
  // A payer's page refuses links above this, so a bigger one could never be paid.
  if (bnbOutWei > PAY_LINK_MAX_WEI) {
    throw new Error(`A pay link asks for at most ${formatEther(PAY_LINK_MAX_WEI)} BNB with gas.`);
  }
  await saveOneTimeKey(ctx.vault, id, key);
  const t = applyEvent(
    createTransfer("in", network.network, id, Date.now(), {
      payLink: true,
      ...(input.pocketOf ? { pocketOf: input.pocketOf } : {}),
      oneTimeBscAddress: key.address,
      noteValue: input.depositWei.toString(),
      amountOut: bnbOutWei.toString(),
      ...deliveryFacts(deliverTo, input),
    }),
    "link_created",
    Date.now(),
  );
  await saveTransfer(ctx.vault, t);
  return t;
}

/**
 * Cancels a pay link nobody has paid yet. It can't be withdrawn from people who have it, so
 * BNB sent to it anyway lands on its one-time address, which this vault can still sweep.
 */
export async function cancelPayLink(ctx: InContext, id: string): Promise<InTransfer> {
  return withTransferLock(id, async () => {
    const t = await loadTransfer(ctx.vault, id);
    if (t?.direction !== "in" || !t.facts.payLink || t.step !== "requested") {
      throw new Error("Only a pay link that is still waiting can be cancelled.");
    }
    const to = t.facts.oneTimeBscAddress as Address | undefined;
    const [balance, reserve] = to
      ? await Promise.all([publicClient.getBalance({ address: to }), poolGasReserve()])
      : [0n, 0n];
    // Only a full payment goes into the pool. Part of one can't, so the link can still be
    // cancelled and what arrived recovered.
    if (payLinkPaid(t, balance, reserve)) {
      throw new Error("BNB has already arrived for this link; it goes into the pool instead.");
    }
    const next = applyEvent(t, "link_cancelled", Date.now(), {
      note:
        balance > 0n ? "Pay link cancelled. Recover the BNB that arrived." : "Pay link cancelled.",
    });
    await saveTransfer(ctx.vault, next);
    return next;
  });
}

/**
 * Whether a pay link got all it asked for: what it named (the deposit plus the gas set aside
 * then), or the deposit plus today's gas. Part of a payment is never deposited: an odd amount
 * would stand out in the pool.
 */
function payLinkPaid(t: InTransfer, balance: bigint, reserve: bigint): boolean {
  const value = BigInt(t.facts.noteValue ?? "0");
  const asked = t.facts.amountOut ? BigInt(t.facts.amountOut) : value + reserve;
  return value > 0n && (balance >= asked || balance - reserve >= value);
}

/** The link a receiver shares, on this site. */
export function payLinkUrl(t: InTransfer, origin = window.location.origin): string {
  const to = t.facts.oneTimeBscAddress;
  const wei = t.facts.amountOut;
  if (!t.facts.payLink || !to || !wei) throw new Error("This transfer is not a pay link.");
  return `${origin}/app/pay#${encodePayLink({ network: t.network, to: to as Address, wei: BigInt(wei) })}`;
}

/**
 * Quote ZEC → exactly `depositWei` plus pool gas, paid to a fresh one-time BSC address.
 * Refunds go back to the shielded receivers of the user's address when 1Click takes it, else
 * to the transparent address (a refund is the only way a bridge in touches it).
 */
export async function startBridgeIn(
  ctx: InContext,
  input: {
    depositWei: bigint;
    /** Where refunds go; any Zcash wallet's address works, NoirWallet's or a pasted one. */
    zcash: Pick<ZcashSender, "shieldedAddress" | "transparentAddress">;
    allowTransparentRefund?: boolean;
    /** Exit the note privately to this BNB Chain address on its own, once the wait ends. */
    deliverTo?: string;
    /** With deliverTo: go once the ASP approves, without the anonymity gate. */
    fast?: boolean;
    /** How many later deposits it waits for before delivering; one when left out. */
    waitDeposits?: number;
    /** With deliverTo: arrive as USDT, swapped by the relayer in the exit transaction. */
    deliverToken?: "USDT";
    /** Hold the ZEC on NEAR's private shard for a few hours before it becomes BNB. */
    hold?: boolean;
  },
): Promise<InTransfer> {
  const transparent = input.zcash.transparentAddress;
  // With no transparent fallback, the shielded refund address must be one 1Click accepts.
  const shielded = input.zcash.shieldedAddress
    ? transparent
      ? shieldedRefundAddress(input.zcash.shieldedAddress, network.network)
      : orchardRefundAddress(input.zcash.shieldedAddress, network.network)
    : undefined;
  if (!shielded && !transparent) throw new Error("Connect a Zcash wallet first.");
  // The transparent address is public and reused; it is only ever used with consent.
  if (!shielded && !input.allowTransparentRefund) throw new TransparentRefundNeeded();
  const deliverTo = await checkDelivery(ctx, input);
  const id = newTransferId();
  // The key is saved only once a quote exists, so a failed quote leaves nothing behind.
  const key: OneTimeKey = newOneTimeKey();
  const bnbOutWei = input.depositWei + (await poolGasReserve());

  const hold = Boolean(input.hold && holdInAvailable);
  const holdAccount = hold ? confidentialAccountId(key.address) : undefined;
  const ask = async (zcashRefundTo: string) => {
    const direct = bridgeInQuote({
      dry: !!holdAccount,
      now: Date.now(),
      bnbOutWei,
      oneTimeBscAddress: key.address,
      zcashRefundTo,
    });
    if (!holdAccount) return getQuote(direct);
    // The hold first parks ZEC privately and swaps it hours later, so it takes what the
    // direct swap would cost today plus a margin for the rate to move in between.
    const today = await getQuote(direct);
    // The real quote refunds into the hold account, so 1Click's status for it names
    // no Zcash address of the payer's; a refund there is released like the held ZEC.
    return getQuote(
      privateDepositQuote({
        dry: false,
        now: Date.now(),
        amountZec: withHoldMargin(today.amountIn),
        account: holdAccount,
      }),
    );
  };
  let q;
  if (shielded) {
    try {
      q = await ask(shielded);
    } catch (e) {
      // Only a refused refund address is worth retrying with the transparent one.
      const refundRefused = e instanceof OneClickError && /refund/i.test(e.message);
      if (!refundRefused || !transparent) throw e;
      if (!input.allowTransparentRefund) throw new TransparentRefundNeeded();
      q = await ask(transparent);
    }
  } else {
    q = await ask(transparent as string);
  }
  if (!q.depositAddress) throw new Error("1Click returned no deposit address.");

  await saveOneTimeKey(ctx.vault, id, key);
  let t = createTransfer("in", network.network, id, Date.now(), {
    oneTimeBscAddress: key.address,
    noteValue: input.depositWei.toString(),
    amountOut: bnbOutWei.toString(),
    ...(holdAccount ? { holdRequested: true, holdAccount, refundToAccount: true } : {}),
    ...deliveryFacts(deliverTo, input),
  });
  t = applyEvent(t, "quote_accepted", Date.now(), {
    facts: {
      oneClickDepositAddress: q.depositAddress,
      amountIn: q.amountIn.toString(),
      ...(q.deadline ? { oneClickDeadline: q.deadline } : {}),
    },
  });
  await saveTransfer(ctx.vault, t);
  return t;
}

/**
 * Sends exactly `zats` from the wallet's shielded balance to a 1Click deposit address, after
 * the checks that prove the payment can't fail for a reason found too late. `mark` saves that
 * the wallet was asked, before it is; `unmark` undoes that only when the error proves nothing
 * went out. Any other error may come after the wallet sent, so the mark stays.
 */
export async function sendShieldedZec(
  zcash: ZcashSender,
  deposit: string,
  zats: bigint,
  marks: { mark: () => Promise<void>; unmark: () => Promise<void> },
): Promise<string> {
  // A wallet with no address isn't connected. Refuse here, before the payment mark, because a
  // "not connected" error from inside the request can come after the wallet already sent.
  if (!zcash.shieldedAddress && !zcash.transparentAddress)
    throw new Error("Connect NoirWallet first. Nothing was sent.");
  if (zcash.chainId && zcash.chainId !== `zcash:${network.network}`)
    throw new Error(
      `NoirWallet is on ${zcash.chainId.replace("zcash:", "")}. Switch it to ${network.network}, then try again. Nothing was sent.`,
    );
  // The payment is shielded only, so a short shielded balance fails in the wallet; say so
  // here instead of holding the payment for 20 minutes on an error that sent nothing.
  const have = zcash.shieldedBalance ? parseAmount(zcash.shieldedBalance, ZEC_DECIMALS) : null;
  if (have !== null && have < zats)
    throw new Error(
      `NoirWallet has ${zcash.shieldedBalance ?? "0"} shielded ZEC; this needs ${zatsToZecString(zats)}. Nothing was sent.`,
    );
  await marks.mark();
  try {
    return await zcash.signAndSendTransaction({
      to: deposit,
      amount: zatsToZecString(zats),
      fundingSource: "shielded",
    });
  } catch (e) {
    // Only an error that proves nothing went out (the user declined, the wallet refused the
    // request) lets the user pay again at once. A timeout or provider error may have sent
    // the ZEC, so the caller keeps checking 1Click for the payment instead.
    if (zcashCertainlyNotSent(e)) await marks.unmark();
    throw new Error(zcashErrorText(e), { cause: e });
  }
}

/** How long a quote must still run when the user is asked to pay it. */
const FUNDING_MIN_QUOTE_LIFE_MS = 10 * MINUTE;

/** The user approves the ZEC payment in NoirWallet, from their shielded balance. */
export async function fundBridgeIn(
  ctx: InContext,
  t: InTransfer,
  zcash: ZcashSender,
): Promise<InTransfer> {
  const deposit = t.facts.oneClickDepositAddress;
  const zats = t.facts.amountIn;
  if (t.step !== "funding" || !deposit || !zats)
    throw new Error("This transfer is not waiting for ZEC.");
  // A payment asked for already may still reach this deposit address: never a second one.
  if (fundingInFlight(t)) {
    throw new Error("Your first payment may still be on its way. Underpass is looking for it.");
  }
  // A shielded payment takes minutes to reach 1Click; one sent near the deadline would arrive
  // after it and be refunded.
  if (fundingClosed(t)) {
    // A payment asked for earlier can still land: the transfer keeps watching for it.
    if (t.facts.fundingRequestedAt !== undefined) {
      throw new Error(
        "The quote ends too soon to pay again. Underpass keeps looking for your ZEC.",
      );
    }
    // Only once 1Click says nothing arrived does the transfer go back to a draft.
    const { status } = await getStatus(deposit);
    const next =
      status === "PENDING_DEPOSIT"
        ? applyEvent(t, "quote_expired", Date.now(), {
            note: "The quote was too close to its deadline to send ZEC.",
          })
        : applyEvent(t, "zec_sent", Date.now(), { note: `1Click has the ZEC (${status}).` });
    await saveTransfer(ctx.vault, next);
    return next;
  }
  let asked: InTransfer = t;
  const txid = await sendShieldedZec(zcash, deposit, BigInt(zats), {
    // Record the request before the wallet sees it: if the page reloads while NoirWallet
    // sends, the transfer looks for the payment at 1Click instead of offering to pay again.
    mark: async () => {
      asked = {
        ...t,
        facts: { ...t.facts, fundingRequestedAt: Date.now() },
        updatedAt: Date.now(),
      };
      await saveTransfer(ctx.vault, asked);
    },
    unmark: async () => {
      const facts = { ...asked.facts };
      delete facts.fundingRequestedAt;
      await saveTransfer(ctx.vault, { ...asked, facts, updatedAt: Date.now() });
    },
  });
  await submitDepositTx(txid, deposit).catch(() => undefined);
  const next = applyEvent(asked, "zec_sent", Date.now(), { facts: { zcashTx: txid } });
  await saveTransfer(ctx.vault, next);
  return next;
}

/**
 * The user says they paid from another Zcash wallet. Recorded like a wallet request, so the
 * payment details step aside while Underpass looks for the ZEC at 1Click, and the user isn't
 * invited to pay a second time from NoirWallet.
 */
export async function markFundingSent(ctx: InContext, t: InTransfer): Promise<InTransfer> {
  if (t.step !== "funding") throw new Error("This transfer is not waiting for ZEC.");
  const next: InTransfer = {
    ...t,
    facts: { ...t.facts, fundingRequestedAt: Date.now() },
    updatedAt: Date.now(),
  };
  await saveTransfer(ctx.vault, next);
  return next;
}

/** How long after a wallet request the app keeps checking 1Click before offering to pay again. */
export const FUNDING_CHECK_MS = 20 * 60_000;

/** How long past the quote's deadline a payment asked for may still reach 1Click. */
const FUNDING_LATE_MS = 10 * MINUTE;

/** The quote's deadline; with none on record, an hour after the quote was taken. */
function fundingDeadline(t: InTransfer): number {
  const parsed = t.facts.oneClickDeadline ? Date.parse(t.facts.oneClickDeadline) : NaN;
  if (Number.isFinite(parsed)) return parsed;
  const quotedAt = t.history.find((h) => h.event === "quote_accepted")?.at ?? t.createdAt;
  return quotedAt + 60 * MINUTE;
}

/**
 * Whether a payment was asked for and may still reach 1Click, so paying again could pay
 * twice: for 20 minutes after the request, and until the quote's deadline plus a margin.
 */
export function fundingInFlight(t: InTransfer, now = Date.now()): boolean {
  const at = t.facts.fundingRequestedAt;
  if (at === undefined) return false;
  return now - at < FUNDING_CHECK_MS || now < fundingDeadline(t) + FUNDING_LATE_MS;
}

/** Whether the quote ends too soon for a payment sent now to reach 1Click in time. */
export function fundingClosed(t: InTransfer, now = Date.now()): boolean {
  return fundingDeadline(t) - now < FUNDING_MIN_QUOTE_LIFE_MS;
}

export function advanceBridgeIn(ctx: InContext, t: InTransfer): Promise<Advance<InTransfer>> {
  return withReadBackoff(t.id, () => advanceBridgeInStep(ctx, t));
}

async function advanceBridgeInStep(ctx: InContext, t: InTransfer): Promise<Advance<InTransfer>> {
  const save = async (next: InTransfer, extra: Omit<Advance<InTransfer>, "transfer"> = {}) => {
    await saveTransfer(ctx.vault, next);
    return { transfer: next, ...extra };
  };
  if (canAutoRetry(t)) return save(applyEvent(t, "retry", Date.now()));
  try {
    switch (t.step) {
      case "requested": {
        // The payer's ZEC arrives here as BNB, sent by 1Click. Wait until what landed covers
        // the pool minimum plus gas; the deposit step then takes it.
        const to = t.facts.oneTimeBscAddress as Address | undefined;
        if (!to) throw new Error("This pay link has no one-time address.");
        const [balance, reserve] = await Promise.all([
          publicClient.getBalance({ address: to }),
          poolGasReserve(),
        ]);
        if (payLinkPaid(t, balance, reserve)) {
          return save(
            applyEvent(t, "payment_received", Date.now(), { note: "The payer's BNB arrived." }),
          );
        }
        // Checked every 30 s for the first hour, then backing off to every 10 minutes: a link
        // can wait days for its payer, and nobody needs it checked twice a minute for that.
        const age = Date.now() - t.createdAt;
        const waitMs =
          balance > 0n || age < 60 * MINUTE
            ? 30 * SECOND
            : Math.min(10 * MINUTE, Math.max(30 * SECOND, Math.floor(age / 12)));
        return {
          transfer: t,
          waitMs,
          detail:
            balance > 0n
              ? "Part of the payment arrived. Cancel the link to recover it."
              : "Waiting for the payer",
        };
      }

      case "funding": {
        // A payment the app didn't see (sent before a reload, or from another wallet) still
        // reaches 1Click; once 1Click has it, the transfer moves on and won't ask again.
        const deposit = t.facts.oneClickDepositAddress;
        if (!deposit) throw new Error("This transfer has no 1Click deposit address.");
        const { status } = await getStatus(deposit);
        const deadline = fundingDeadline(t);
        if (status === "INCOMPLETE_DEPOSIT") {
          // Less ZEC than quoted arrived: 1Click refunds it after the deadline. Paying the
          // full amount again would not complete it, so the payment request steps aside.
          if (Date.now() > deadline) {
            return save(
              applyEvent(t, "zec_sent", Date.now(), {
                facts: { incompleteDeposit: true },
                note: "1Click got less ZEC than quoted; watching for its refund.",
              }),
            );
          }
          const marked = t.facts.incompleteDeposit
            ? t
            : { ...t, facts: { ...t.facts, incompleteDeposit: true }, updatedAt: Date.now() };
          return save(marked, {
            waitMs: 30 * SECOND,
            detail: t.facts.refundToAccount
              ? "1Click received less ZEC than quoted. It refunds it after the deadline, and Underpass sends it on."
              : "1Click received less ZEC than quoted. It refunds it to your refund address after the deadline.",
          });
        }
        if (status !== "PENDING_DEPOSIT") {
          return save(
            applyEvent(t, "zec_sent", Date.now(), { note: `1Click has the ZEC (${status}).` }),
          );
        }
        // Long past the quote's deadline with nothing paid: retire it. A payment that still
        // arrives that late is refunded by 1Click to the refund address.
        if (!fundingInFlight(t) && Date.now() > deadline + 60 * MINUTE) {
          return save(
            applyEvent(t, "quote_expired", Date.now(), {
              note: "The quote expired before ZEC was sent.",
            }),
          );
        }
        return {
          transfer: t,
          // A payout to people waits on this: once the ZEC is sent, look often.
          waitMs: (t.facts.group && fundingInFlight(t) ? 5 : 30) * SECOND,
          ...(fundingInFlight(t) ? { detail: "Looking for your ZEC at 1Click" } : {}),
        };
      }

      case "swapping": {
        const deposit = t.facts.oneClickDepositAddress;
        if (!deposit) throw new Error("This transfer has no 1Click deposit address.");
        const { status, confidentiality } = await getStatus(deposit);
        // What 1Click says it ran, kept for the receipt: its quote signature doesn't cover this.
        const said = confidentiality ? { swapConfidentiality: confidentiality } : {};
        switch (swapOutcome(status)) {
          case "success": {
            if (!t.facts.holdAccount)
              return save(applyEvent(t, "swap_succeeded", Date.now(), { facts: said }));
            // A Pocket: the ZEC stays in the account until the user spends it.
            if (t.facts.pocket) {
              return save(
                applyEvent(t, "pocket_funded", Date.now(), {
                  facts: said,
                  note: "The ZEC is in your Pocket on NEAR's private shard.",
                }),
              );
            }
            // Pay a group: everyone is paid from the account, spread out if the payer chose that.
            if (t.facts.group) {
              return save(
                applyEvent(t, "group_funded", Date.now(), {
                  facts: said,
                  note: "The ZEC is in the private account; paying everyone.",
                }),
              );
            }
            const now = Date.now();
            return save(
              applyEvent(t, "swap_to_hold", now, {
                facts: { ...said, payoutAt: pickPayoutAt(now, secureRandom01()) },
              }),
            );
          }
          case "refunded":
            if (t.facts.refundToAccount && t.facts.holdAccount) return save(refundedIntoAccount(t));
            return save(
              applyEvent(t, "swap_refunded", Date.now(), { note: "1Click refunded the ZEC." }),
            );
          case "failed":
            return save(applyEvent(t, "fail", Date.now(), { error: `1Click reported ${status}.` }));
          default:
            return {
              transfer: t,
              // Someone is waiting to be paid from this ZEC: look often.
              waitMs: (t.facts.group ? 5 : 20) * SECOND,
              detail: `1Click: ${status.toLowerCase().replaceAll("_", " ")}`,
            };
        }
      }

      case "holding":
        return await releaseHold(ctx, t, save);

      case "paying_out":
        return await trackRelease(t, save);

      case "pocket":
      case "paying_group":
        return await payGroup(ctx, t, save);

      case "received":
      case "depositing":
        return await depositIn(ctx, t, save);

      case "awaiting_asp": {
        const pool = await openOneTimePool(ctx.vault, t.id);
        await pool.discoverNotes();
        // Discovery rebuilds notes without their deposit secret; put it back from the record.
        const record = await loadDepositRecord(ctx.vault, t.id);
        if (record) await restoreDepositSecret(pool, record.pendingNote);
        await savePool(pool, { store: ctx.vault, name: poolName(t.id) });
        const note = t.facts.noteCommitment
          ? await findNote(pool, t.facts.noteCommitment)
          : (await poolNotes(pool))[0];
        const facts = note && !t.facts.noteCommitment ? { noteCommitment: note.commitment } : {};
        if (note?.status === "ACTIVE")
          return save(applyEvent(t, "asp_approved", Date.now(), { facts }));
        if (note?.status === "REJECTED")
          return save(applyEvent(t, "asp_rejected", Date.now(), { facts }));
        return { transfer: t, waitMs: MINUTE };
      }

      case "exiting":
        return await trackExit(ctx.vault, t);

      case "in_pool":
        return await deliverNote(ctx, t);

      default:
        return { transfer: t };
    }
  } catch (e) {
    // A step may have saved progress (a signed send, say) before it threw; fail from that copy,
    // or the saved facts are overwritten and the retry can't find them.
    const latest = ((await loadTransfer(ctx.vault, t.id)) as InTransfer | undefined) ?? t;
    // A 1Click outage that outlasted the client's own retries: wait and try this step again.
    if (e instanceof OneClickError && e.retryable) {
      return { transfer: latest, waitMs: MINUTE, detail: `${e.message} Retrying in a minute.` };
    }
    // Waiting steps only read; a read that failed is tried again rather than stopping here.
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

/** Exit a rejected bridge-in deposit to the one-time address (the only place it can go). */
export async function ragequitIn(ctx: InContext, t: InTransfer): Promise<InTransfer> {
  if (!t.facts.noteCommitment) throw new Error("This transfer has no note.");
  // Only from a step that may ragequit: checked before anything is sent.
  nextStep("in", t.step, "ragequit_sent");
  const pool = await openOneTimePool(ctx.vault, t.id);
  await pool.discoverNotes();
  // Already ragequit before the page heard back: record it instead of sending again.
  if ((await findNote(pool, t.facts.noteCommitment))?.status === "EXITED") {
    const done = applyEvent(
      applyEvent(t, "ragequit_sent", Date.now()),
      "ragequit_confirmed",
      Date.now(),
    );
    await saveTransfer(ctx.vault, done);
    return done;
  }
  const record = await loadDepositRecord(ctx.vault, t.id);
  if (record) await restoreDepositSecret(pool, record.pendingNote);
  const receipt = await pool.rageQuit({ commitment: t.facts.noteCommitment as `0x${string}` });
  if (!receipt.status) {
    throw new Error(`The ragequit reverted (${receipt.txHash}). The note is untouched; try again.`);
  }
  let next = applyEvent(t, "ragequit_sent", Date.now(), { facts: { ragequitTx: receipt.txHash } });
  next = applyEvent(next, "ragequit_confirmed", Date.now());
  await savePool(pool, { store: ctx.vault, name: poolName(t.id) });
  await saveTransfer(ctx.vault, next);
  return next;
}

/**
 * What the one-time address can put in the pool: the quoted amount, or less if gas has risen
 * since the quote and the arrival no longer covers it. `null` if what is left after gas is
 * under the pool minimum. `reserve` is the same gas allowance the quote added.
 */
export function depositAmount(balance: bigint, quoted: bigint, reserve: bigint): bigint | null {
  const min = network.privacyPools?.nativeMinDepositWei ?? 0n;
  const spendable = balance - reserve;
  const amount = spendable < quoted ? spendable : quoted;
  return amount >= min && amount > 0n ? amount : null;
}

/** Down to a thousandth of a BNB, so a held deposit's amount doesn't stand out. */
export function roundDownWei(wei: bigint): bigint {
  const grid = 10n ** 15n;
  return wei > 0n ? (wei / grid) * grid : 0n;
}

type Save = (
  n: InTransfer,
  extra?: Omit<Advance<InTransfer>, "transfer">,
) => Promise<Advance<InTransfer>>;

/**
 * 1Click refunded a payment into the one-time account instead of to a Zcash address. A
 * Pocket or a group sends all of it back to the payer's shielded address; a held bridge in
 * releases it to BNB as planned.
 */
function refundedIntoAccount(t: InTransfer): InTransfer {
  const now = Date.now();
  const facts = { refundedToAccount: true };
  if (t.facts.pocket) {
    return applyEvent(t, "pocket_funded", now, {
      facts: { ...facts, pocketClosing: true },
      note: "1Click refunded the payment into the Pocket's account; Underpass sends it back to your shielded address.",
    });
  }
  if (t.facts.group) {
    return applyEvent(t, "group_funded", now, {
      facts: { ...facts, group: cancelled(t.facts.group, () => true) },
      note: "1Click refunded the payment into the private account; nobody is paid, and Underpass sends it back to your shielded address.",
    });
  }
  return applyEvent(t, "swap_to_hold", now, {
    facts: { ...facts, payoutAt: pickPayoutAt(now, secureRandom01()) },
    note: "1Click refunded the ZEC into the private account; it is released to BNB as planned.",
  });
}

/** Drops a reverted pool deposit's hash and bytes from its record; the prepared deposit stays. */
async function forgetDepositSend(vault: Vault, id: string, record: DepositRecord): Promise<void> {
  const next: DepositRecord = { ...record };
  delete next.txHash;
  delete next.rawTx;
  await vault.put(`deposit/${id}`, next);
}

/**
 * Bridge in's pool deposit, made by the one-time key. Prepared and saved first (see
 * `lib/deposit.ts`), then signed and saved, then broadcast, so a reload at any point resumes
 * the same deposit instead of starting a second one or losing the note's deposit secret.
 */
async function depositIn(ctx: InContext, t: InTransfer, save: Save): Promise<Advance<InTransfer>> {
  const key = await loadOneTimeKey(ctx.vault, t.id);
  if (!key) throw new Error("The one-time key for this transfer is missing from the vault.");
  const value = BigInt(t.facts.noteValue ?? "0");
  const pool = await openOneTimePool(ctx.vault, t.id);
  let record = await loadDepositRecord(ctx.vault, t.id);

  if (!record) {
    const [balance, latest, pending] = await Promise.all([
      publicClient.getBalance({ address: key.address }),
      publicClient.getTransactionCount({ address: key.address }),
      publicClient.getTransactionCount({ address: key.address, blockTag: "pending" }),
    ]);
    if (pending > latest) {
      return { transfer: t, waitMs: 15 * SECOND, detail: "Registering the pool keystore" };
    }
    if (balance === 0n) {
      return { transfer: t, waitMs: 15 * SECOND, detail: "Waiting for the BNB to arrive" };
    }
    const reserve = await poolGasReserve();
    // A held bridge in swaps all its ZEC, so what arrives varies with the rate: deposit all
    // of it on a round grid instead of the planned amount.
    const amount = depositAmount(
      balance,
      t.facts.holdAccount ? roundDownWei(balance - reserve) : value,
      reserve,
    );
    if (amount === null) {
      throw new Error(
        "The BNB that arrived doesn't cover the pool minimum plus gas. It is still on the " +
          "one-time address; retry when gas is cheaper.",
      );
    }
    // A pay link deposits the round amount it asked for, or nothing: gas that rose since the
    // link was made would otherwise leave an odd amount in the pool, easy to pick out.
    if (t.facts.payLink && amount !== value) {
      throw new Error(
        `Gas now costs more than this link set aside, so the ${formatEther(value)} BNB deposit ` +
          "doesn't fit. The BNB is on the one-time address: recover it, or try again when gas is cheaper.",
      );
    }
    // Registers the one-time keystore if needed, proves the deposit and saves the note.
    record = await prepareDeposit(ctx.vault, t.id, pool, amount);
  }

  // Resume a signed deposit in either step: before it is recorded as sent (`received`), and
  // after (`depositing`), where a dropped transaction must be signed again or it never lands.
  const check =
    record.txHash && record.rawTx
      ? await checkSignedSend(key.address, record.txHash, record.rawTx)
      : NOT_SIGNED;
  const sentFacts = (hash: string): InTransfer => {
    if (t.step === "received") {
      return applyEvent(t, "deposit_sent", Date.now(), {
        facts: { depositTx: hash },
        unset: ["depositReverted"],
      });
    }
    // A new send after a revert: the BNB is on its way into the pool again, so it can no
    // longer be swept as if no note could come of it.
    const facts = { ...t.facts, depositTx: hash };
    delete facts.depositReverted;
    return { ...t, facts, updatedAt: Date.now() };
  };
  switch (record.txHash && !record.rawTx ? "track" : resumeSignedSend(check)) {
    case "send": {
      const signed = await signTransfer(
        key,
        record.tx.to,
        hexToBigInt(record.tx.value),
        record.tx.data,
      );
      record = await recordDepositSent(ctx.vault, t.id, record, signed.hash, signed.raw);
      await broadcast(signed.raw);
      return save(sentFacts(signed.hash), { waitMs: 15 * SECOND, detail: "Pool deposit sent" });
    }
    case "rebroadcast":
      if ((await rebroadcast(record.rawTx as Hex)) === "dropped") {
        // The nonce is unused, so signing again with that same nonce is safe: only one of the
        // two can land. A nonce read from the node could be the next one if the first is
        // still in some mempool, and then both could.
        const nonce = rawNonce(record.rawTx as Hex);
        if (nonce === undefined) throw new Error("The saved pool deposit can't be read.");
        const signed = await signTransfer(
          key,
          record.tx.to,
          hexToBigInt(record.tx.value),
          record.tx.data,
          { nonce },
        );
        record = await recordDepositSent(ctx.vault, t.id, record, signed.hash, signed.raw);
        await broadcast(signed.raw);
        return save(sentFacts(signed.hash), {
          waitMs: 15 * SECOND,
          detail: "Pool deposit signed again",
        });
      }
      return { transfer: t, waitMs: 15 * SECOND, detail: "Pool deposit sent again" };
    case "wait":
      return { transfer: t, waitMs: 15 * SECOND, detail: "Pool deposit pending on BNB Chain" };
    case "replaced": {
      // An earlier signing of this deposit landed under another hash; the snapshot has it.
      const onChain = findDeposit(await loadPoolActivity(), record.pendingNote.commitment as Hex);
      if (!onChain) {
        return { transfer: t, waitMs: MINUTE, detail: "Looking for the pool deposit" };
      }
      record = await recordDepositSent(ctx.vault, t.id, record, onChain.txHash);
      break;
    }
    case "track":
    case "reverted":
      break;
  }
  if (t.step === "received") {
    t = sentFacts(record.txHash as string);
    await saveTransfer(ctx.vault, t);
  }

  const r = await settleDeposit(pool, record);
  switch (r.state) {
    case "pending":
      return { transfer: t, waitMs: 15 * SECOND, detail: "Pool deposit pending on BNB Chain" };
    case "reverted":
      // Forget the reverted transaction, so Try again signs a new one at a fresh nonce
      // instead of finding the same revert every time.
      await forgetDepositSend(ctx.vault, t.id, record);
      return save(
        applyEvent(t, "fail", Date.now(), {
          error:
            "The pool deposit reverted, so no note was made. Recover the BNB from the one-time address, or try again.",
          facts: { depositReverted: true },
        }),
      );
    case "confirmed":
      await savePool(pool, { store: ctx.vault, name: poolName(t.id) });
      return save(
        applyEvent(t, "deposit_confirmed", Date.now(), {
          facts: {
            noteCommitment: r.commitment,
            poolLabel: r.label,
            noteValue: r.value.toString(),
          },
        }),
      );
  }
}

/**
 * A held bridge in, once its random time comes: swap all the ZEC in the private account to
 * BNB on the one-time address with one intent the one-time key signs.
 */
async function releaseHold(
  ctx: InContext,
  t: InTransfer,
  save: Save,
): Promise<Advance<InTransfer>> {
  const wait = (t.facts.payoutAt ?? 0) - Date.now();
  if (wait > 0) {
    return {
      transfer: t,
      waitMs: Math.min(wait, 5 * MINUTE),
      detail: `Held on NEAR's private shard; released in about ${duration(wait / 1000)}`,
    };
  }
  const { holdAccount: account, oneTimeBscAddress } = t.facts;
  if (!account || !oneTimeBscAddress) throw new Error("This transfer is missing its hold account.");
  const key = await loadOneTimeKey(ctx.vault, t.id);
  if (!key) throw new Error("The one-time key for this transfer is missing from the vault.");
  if (confidentialAccountId(key.address) !== account) {
    throw new Error("The vault's one-time key does not match the hold account.");
  }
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
  // A release whose intent was submitted before a reload is tracked, not sent twice.
  const prior = t.facts.payoutDepositAddress;
  if (prior && !t.facts.payoutIntentHash) {
    const { status } = await getStatus(prior);
    if (swapOutcome(status) === "success" || IN_FLIGHT.has(status) || held === 0n) {
      // What the quote promised, saved with it, so the receipt doesn't show an old amount.
      const quoted = t.facts.payoutQuotedOut;
      const agreedOut = t.facts.agreedOut ?? t.facts.amountOut;
      return save(
        applyEvent(t, "payout_sent", Date.now(), {
          // The agreement is kept apart, so a refunded release can't lower the next floor.
          ...(quoted ? { facts: { amountOut: quoted, ...(agreedOut ? { agreedOut } : {}) } } : {}),
          note: "Found the release already under way after a reload.",
        }),
        { waitMs: 15 * SECOND },
      );
    }
    if (payoutMaySettle(t.facts.payoutQuotedAt, Date.now(), t.facts.payoutQuoteDeadline)) {
      return {
        transfer: t,
        waitMs: 30 * SECOND,
        detail: "Checking the release started before the reload",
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
  const attempts = t.facts.payoutAttempts ?? 0;
  let pending: InTransfer = t;
  // The amount agreed at the start, kept apart from each release's own quote, so a refunded
  // release can't lower the floor for the next one.
  const agreedText = t.facts.agreedOut ?? t.facts.amountOut;
  const paidIn = BigInt(t.facts.amountIn ?? "0");
  // A refund of less than was quoted (a short payment) releases what came back, so the
  // floor shrinks with it; otherwise it would wait for a rate it can never get.
  const base = agreedText ? BigInt(agreedText) : 0n;
  const agreed =
    t.facts.refundedToAccount && paidIn > 0n && held < paidIn ? (base * held) / paidIn : base;
  const minOut =
    agreed > 0n
      ? // The wait for a better rate counts from the release's first try, not from a refund.
        holdFloorApplies(t.facts.holdSince ?? t.facts.payoutAt)
        ? holdInFloor(agreed)
        : holdLateFloor(agreed)
      : undefined;
  let sent;
  try {
    sent = await sendHeldZec({
      key,
      account,
      amount: held,
      attempts,
      minOut,
      quote: holdReleaseQuote({
        dry: false,
        now: Date.now(),
        amountZec: held,
        account,
        oneTimeBscAddress,
      }),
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
  } catch (e) {
    if (!(e instanceof HoldBelowFloor)) throw e;
    return {
      transfer: t,
      waitMs: 10 * MINUTE,
      detail: `The rate would give ${formatEther(e.amountOut)} BNB, below the ${formatEther(e.minOut)} you agreed to. Waiting up to a day for it to recover.`,
    };
  }
  return save(
    applyEvent(pending, "payout_sent", Date.now(), {
      facts: {
        payoutDepositAddress: sent.depositAddress,
        payoutIntentHash: sent.intentHash,
        payoutAttempts: attempts + 1,
        amountOut: sent.amountOut.toString(),
        // The agreement itself, not this release's share of it, so it never shrinks twice.
        ...(base > 0n ? { agreedOut: base.toString() } : {}),
      },
    }),
    { waitMs: 15 * SECOND, detail: "Release sent" },
  );
}

async function trackRelease(t: InTransfer, save: Save): Promise<Advance<InTransfer>> {
  const deposit = t.facts.payoutDepositAddress;
  if (!deposit) throw new Error("This transfer has no release deposit address.");
  const { status } = await getStatus(deposit);
  switch (swapOutcome(status)) {
    case "success":
      return save(applyEvent(t, "payout_succeeded", Date.now()));
    case "refunded":
    case "failed":
      // Refunds go back to the private account, so the release can be tried again shortly.
      return save(
        applyEvent(t, "payout_refunded", Date.now(), {
          facts: {
            payoutAt: Date.now() + 2 * MINUTE,
            holdSince: t.facts.holdSince ?? t.facts.payoutAt ?? Date.now(),
          },
          note: `1Click reported ${status} for the release; the ZEC stays in the private account.`,
        }),
      );
    default:
      return {
        transfer: t,
        waitMs: 15 * SECOND,
        detail: `Release: ${status.toLowerCase().replaceAll("_", " ")}`,
      };
  }
}

/**
 * Change where a note delivers itself, or cancel the delivery (`to` null) so the user exits
 * it by hand. Only before the exit has started: once the relayer has it, the address is
 * fixed.
 */
export async function setDelivery(
  ctx: InContext,
  t: InTransfer,
  to: string | null,
): Promise<InTransfer> {
  if (t.facts.exitStartedAt !== undefined || t.step === "exiting" || isTerminal(t))
    throw new Error("The exit has already started; its address can't change.");
  const facts = { ...t.facts };
  if (to === null) {
    delete facts.deliverTo;
    delete facts.deliverToken;
  } else {
    // The same checks as when the delivery was first set, the relayer's USDT limit included:
    // a note above it would wait at the exit for a swap the relayer refuses.
    const deliverTo = await checkDelivery(ctx, {
      depositWei: BigInt(t.facts.noteValue ?? "0"),
      deliverTo: to,
      ...(facts.deliverToken ? { deliverToken: facts.deliverToken } : {}),
    });
    if (!deliverTo) throw new Error("Name an address to deliver to.");
    facts.deliverTo = deliverTo;
    if (facts.releaseDelaySeconds === undefined)
      facts.releaseDelaySeconds = pickReleaseDelaySeconds(secureRandom01());
  }
  const next: InTransfer = { ...t, facts, updatedAt: Date.now() };
  await saveTransfer(ctx.vault, next);
  return next;
}

/**
 * One-step delivery: a note with an address to go to exits there privately on its own, as
 * soon as the anonymity wait ends (in fast mode, as soon as the ASP has approved it).
 */
async function deliverNote(ctx: InContext, t: InTransfer): Promise<Advance<InTransfer>> {
  const to = t.facts.deliverTo;
  if (!to || !t.facts.noteCommitment) return { transfer: t };
  const rule = waitRuleOf(t.facts);
  const gate = await gateFor(t.facts.noteCommitment, await loadTransfers(ctx.vault), rule);
  if (!gate) return { transfer: t, waitMs: 5 * MINUTE, detail: "Waiting for the ASP snapshot" };
  if (!gate.ready && !t.facts.fastMode) {
    const eta = gate.etaSeconds === null ? "quiet pool" : `~${duration(gate.etaSeconds)}`;
    return {
      transfer: t,
      waitMs: 5 * MINUTE,
      detail: `Delivers once the wait ends: ${String(gate.laterDeposits)} of ${String(rule.minLaterDeposits)} deposits, ${eta}`,
    };
  }
  if (!t.facts.fastMode) {
    // As on bridge out: a random wait after the gate opens, so the exit's time can't be
    // computed from the deposit's.
    const delay = t.facts.releaseDelaySeconds;
    if (delay === undefined) {
      const facts = {
        ...t.facts,
        releaseDelaySeconds: pickReleaseDelaySeconds(secureRandom01(), releaseWindowOf(t.facts)),
      };
      const next = { ...t, facts, updatedAt: Date.now() };
      await saveTransfer(ctx.vault, next);
      return { transfer: next, waitMs: SECOND };
    }
    const wait = releaseWaitSeconds(
      gate.depositedAt,
      gate.laterTimes,
      Math.floor(Date.now() / 1000),
      delay,
      rule,
    );
    if (wait > 0) {
      return {
        transfer: t,
        waitMs: Math.min(wait * 1000, 5 * MINUTE),
        detail: `Wait over. Delivers at a random time, in about ${duration(wait)}, so its timing can't be matched`,
      };
    }
  }
  const done = await exitNote(ctx.vault, t, to as Address, {
    force: !gate.ready,
    ...(t.facts.deliverToken ? { token: t.facts.deliverToken } : {}),
  });
  return { transfer: done, waitMs: SECOND };
}
