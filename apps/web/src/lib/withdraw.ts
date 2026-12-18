import {
  FeeCommitmentExpired,
  InvalidTransactParams,
  ProofGenerationFailed,
} from "@0xbow/privacy-pools-v2-sdk";
import {
  checkWithdrawQuote,
  MIN_QUOTE_LIFE_TO_RELAY_MS,
  RelayerQuoteError,
  withdrawAmountFor,
} from "@underpass/core";
import { numberToHex, type Address, type Hex } from "viem";
import { network } from "./network";
import type { PoolSession } from "./pools";
import { estimateRelayerFee } from "./relayer";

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
 */
export async function prepareRelayedWithdraw(
  pool: PoolSession,
  note: { commitment: Hex; value: Hex },
  recipient: Address,
  minLifeMs: number,
): Promise<PreparedRelay> {
  const pools = network.privacyPools;
  if (!pools) throw new Error(network.unavailable.privacyPools ?? "Privacy Pools unavailable");
  const noteValue = BigInt(note.value);
  for (let attempt = 1; ; attempt++) {
    try {
      const amount = withdrawAmountFor(noteValue, await estimateRelayerFee(noteValue, recipient));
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
