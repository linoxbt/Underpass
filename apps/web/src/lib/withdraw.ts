import {
  FeeCommitmentExpired,
  InvalidTransactParams,
  ProofGenerationFailed,
} from "@0xbow/privacy-pools-v2-sdk";
import {
  checkSwapQuote,
  checkWithdrawQuote,
  MIN_QUOTE_LIFE_TO_RELAY_MS,
  RelayerQuoteError,
  withdrawAmountFor,
} from "@underpass/core";
import { formatEther, numberToHex, type Address, type Hex } from "viem";
import { network } from "./network";
import type { PoolSession } from "./pools";
import { estimateRelayerFee, loadRelayer } from "./relayer";
import { swapLimitWei } from "./relayer-details";

type RelayOption = Awaited<ReturnType<PoolSession["prepareWithdraw"]>>["relayerOptions"][number];

export type PreparedRelay = {
  option: RelayOption;
  /** What the recipient receives, in wei. */
  amount: bigint;
  fee: bigint;
  /** Epoch ms the relayer's fee commitment expires. */
  expiresAt: number;
};

const ATTEMPTS = 3;

/**
 * Prepares a relayed withdrawal of a whole note to `recipient`. The relayer's fee comes on top
 * of the amount asked for, so the amount is the note minus a fee estimate; the signed quote
 * is then checked to fit in the note, to pay `recipient`, and to have `minLifeMs` left.
 * A gas move or a slow proof is retried with a fresh quote.
 *
 * With `partAmount` (a part of a split withdrawal), the recipient gets exactly that; the fee
 * comes on top and the rest of the note stays in the pool as a change note.
 */
export async function prepareRelayedWithdraw(
  pool: PoolSession,
  note: { commitment: Hex; value: Hex },
  recipient: Address,
  minLifeMs: number,
  partAmount?: bigint,
): Promise<PreparedRelay> {
  const pools = network.privacyPools;
  if (!pools) throw new Error(network.unavailable.privacyPools ?? "Privacy Pools unavailable");
  const noteValue = BigInt(note.value);
  for (let attempt = 1; ; attempt++) {
    try {
      const amount =
        partAmount ?? withdrawAmountFor(noteValue, await estimateRelayerFee(noteValue, recipient));
      if (amount <= 0n || amount >= noteValue) {
        throw new RelayerQuoteError("This part is larger than what is left in the note.", false);
      }
      const prepared = await pool.prepareWithdraw({
        inputCommitments: [note.commitment],
        amount: numberToHex(amount),
        tokenId: pools.nativeAsset,
        recipientAddress: recipient,
      });
      const option = prepared.relayerOptions[0];
      if (!option) throw new RelayerQuoteError("The relayer returned no quote.", true);
      const checked = checkWithdrawQuote(option.selectedQuote.quote, {
        noteValue,
        amount,
        recipient,
        asset: pools.nativeAsset,
        now: Date.now(),
        minLifeMs,
      });
      return { option, amount, fee: checked.fee, expiresAt: checked.expiresAt };
    } catch (e) {
      if (e instanceof RelayerQuoteError && e.retryable && attempt < ATTEMPTS) continue;
      throw e;
    }
  }
}

/** True while the prepared quote still has time for the proof and the relay. */
export function stillRelayable(p: PreparedRelay, now = Date.now()): boolean {
  return p.expiresAt - now >= MIN_QUOTE_LIFE_TO_RELAY_MS;
}

/**
 * Errors the SDK raises before anything reaches the relayer: the withdrawal certainly did not
 * go out, so it is safe to quote again at once instead of waiting out the grace period.
 */
export function failedBeforeRelay(e: unknown): boolean {
  return (
    e instanceof FeeCommitmentExpired ||
    e instanceof ProofGenerationFailed ||
    e instanceof InvalidTransactParams ||
    e instanceof RelayerQuoteError
  );
}

type SwapRelay = Parameters<PoolSession["relayWithdrawAndSwap"]>[0];

export type PreparedSwap = {
  params: SwapRelay;
  fee: bigint;
  /** Least USDT the recipient gets, in its smallest unit (18 decimals on BNB Chain). */
  minOut: bigint;
  /** LI.FI's estimate of the USDT out, for display. */
  estimatedOut: bigint;
  expiresAt: number;
};

/** Slippage on the swap, as a fraction: 1%. */
const SWAP_SLIPPAGE = 0.01;

/**
 * Prepares a relayed withdraw-and-swap of a whole note: the relayer withdraws it, swaps the
 * BNB for USDT through its swap contract, and pays `recipient` the USDT, in one transaction.
 * The SDK checks the signed routing pays `recipient` in USDT and matches the swap calldata;
 * this adds the fee cap, a real minimum out, and the quote's time left.
 */
export async function prepareRelayedSwap(
  pool: PoolSession,
  note: { commitment: Hex; value: Hex },
  recipient: Address,
  minLifeMs: number,
): Promise<PreparedSwap> {
  const pools = network.privacyPools;
  if (!pools?.usdt) throw new Error("USDT exits aren't available on this network.");
  const usdt = pools.usdt;
  const noteValue = BigInt(note.value);
  const limit = await swapLimitWei();
  if (limit === null) throw new Error("The relayer isn't swapping on BNB Chain right now.");
  if (noteValue > limit) {
    throw new Error(
      `The relayer swaps notes up to ${formatEther(limit)} BNB; exit this one as BNB.`,
    );
  }
  const { info } = await loadRelayer();
  for (let attempt = 1; ; attempt++) {
    try {
      const q = await pool.prepareSwapQuote({
        relayerInfo: info,
        amount: numberToHex(noteValue),
        tokenId: pools.nativeAsset,
        outputToken: usdt,
        recipientAddress: recipient,
        dustRecipient: recipient,
        slippage: SWAP_SLIPPAGE,
      });
      const checked = checkSwapQuote(
        {
          feeAmount: q.feeAmount,
          minOutputAmount: BigInt(q.minOutputAmount).toString(),
          expiration: q.selectedQuote.quote.feeCommitment.expiration,
        },
        { noteValue, now: Date.now(), minLifeMs },
      );
      return {
        params: {
          inputCommitments: [note.commitment],
          // The relay takes the net (gross minus fee); prepareSwapQuote took the gross.
          amount: q.netAmount,
          tokenId: pools.nativeAsset,
          recipientAddress: recipient,
          dustRecipient: recipient,
          outputToken: usdt,
          minOutputAmount: q.minOutputAmount,
          swapCalldata: q.swapCalldata,
          swapTarget: q.swapTarget,
          approvalAddress: q.approvalAddress,
          selectedQuote: q.selectedQuote,
        },
        fee: checked.fee,
        minOut: checked.minOut,
        estimatedOut: BigInt(q.estimatedOutput),
        expiresAt: checked.expiresAt,
      };
    } catch (e) {
      if (e instanceof RelayerQuoteError && e.retryable && attempt < ATTEMPTS) continue;
      throw e;
    }
  }
}
