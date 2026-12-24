import {
  FeeCommitmentExpired,
  InvalidTransactParams,
  ProofGenerationFailed,
} from "@0xbow/privacy-pools-v2-sdk";
import {
  checkSwapQuote,
  checkWithdrawQuote,
  MIN_QUOTE_LIFE_TO_RELAY_MS,
  referenceSwapOut,
  RelayerQuoteError,
  SWAP_SLIPPAGE_BPS,
  withdrawAmountFor,
} from "@underpass/core";
import { formatEther, numberToHex, parseAbi, type Address, type Hex } from "viem";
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
  /** The same swap at Chainlink's BNB/USD price; the estimate is within 3% of it. */
  referenceOut: bigint;
  expiresAt: number;
};

/** Slippage on the swap, as a fraction: 1%. */
const SWAP_SLIPPAGE = Number(SWAP_SLIPPAGE_BPS) / 10_000;

/** Chainlink's BNB/USD feed on BNB Chain mainnet (8 decimals). */
export const BNB_USD_FEED: Address = "0x0567F2323251f0Aab15c8dFb1967E4e8A7D42aeE";
/** A price older than this is not used: the feed updates at least hourly. */
const PRICE_MAX_AGE_S = 2 * 3600;

export type ReferencePrice = { price: bigint; decimals: number };

/**
 * BNB in USD from Chainlink, read on the read RPC. It asks for the price only, never an
 * amount, so the read says nothing about the swap. USDT on BNB Chain is taken as one dollar.
 */
export async function bnbUsdReference(now = Date.now()): Promise<ReferencePrice> {
  if (network.bsc.id !== 56)
    throw new RelayerQuoteError("No reference price on this network.", false);
  const { publicClient } = await import("./flows/common");
  const abi = parseAbi([
    "function latestRoundData() view returns (uint80, int256, uint256, uint256, uint80)",
    "function decimals() view returns (uint8)",
  ]);
  const [round, decimals] = await Promise.all([
    publicClient.readContract({ address: BNB_USD_FEED, abi, functionName: "latestRoundData" }),
    publicClient.readContract({ address: BNB_USD_FEED, abi, functionName: "decimals" }),
  ]);
  const [, answer, , updatedAt] = round;
  if (answer <= 0n || Number(updatedAt) < now / 1000 - PRICE_MAX_AGE_S) {
    throw new RelayerQuoteError("Chainlink's BNB price is stale; try again later.", true);
  }
  return { price: answer, decimals };
}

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
  referencePrice: () => Promise<ReferencePrice> = bnbUsdReference,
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
      // LI.FI sets the on-chain floor, so its estimate is held to an independent price.
      const { price, decimals } = await referencePrice();
      const swapIn = BigInt(q.netAmount) - BigInt(q.dustAmount ?? "0x0");
      const checked = checkSwapQuote(
        {
          feeAmount: q.feeAmount,
          minOutputAmount: BigInt(q.minOutputAmount).toString(),
          estimatedOutput: BigInt(q.estimatedOutput).toString(),
          expiration: q.selectedQuote.quote.feeCommitment.expiration,
        },
        {
          noteValue,
          now: Date.now(),
          minLifeMs,
          referenceOut: referenceSwapOut(swapIn, price, decimals),
          slippageBps: SWAP_SLIPPAGE_BPS,
        },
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
        estimatedOut: checked.estimatedOut,
        referenceOut: checked.referenceOut,
        expiresAt: checked.expiresAt,
      };
    } catch (e) {
      if (e instanceof RelayerQuoteError && e.retryable && attempt < ATTEMPTS) continue;
      throw e;
    }
  }
}
