import { bridgeInQuote, bridgeOutQuote, throwawayTransparentAddress } from "@underpass/core";
import { newOneTimeKey } from "./keys";
import { network } from "./network";
import { getQuote } from "./oneclick";
import { relayerFeeBps } from "./relayer";

/** Fallback relayer fee when its details can't be read (its published value on Dec 17: 10 bps). */
const FALLBACK_RELAYER_FEE_BPS = 10;

/**
 * Dry quotes for the forms. Every address in them is a throwaway, never the user's own, so
 * asking for an estimate tells 1Click nothing about the user's wallets. The real addresses
 * only reach 1Click in the quote for an actual transfer.
 */
export async function estimateBridgeOut(amountWei: bigint) {
  const bps = BigInt((await relayerFeeBps().catch(() => null)) ?? FALLBACK_RELAYER_FEE_BPS);
  const swapIn = amountWei - (amountWei * bps) / 10_000n;
  const res = await getQuote(
    bridgeOutQuote({
      dry: true,
      now: Date.now(),
      amountWei: swapIn,
      zcashRecipient: throwawayTransparentAddress(network.network),
      refundTo: newOneTimeKey().address,
    }),
  );
  return { swapIn, zecOut: res.amountOut, seconds: res.seconds };
}

export async function estimateBridgeIn(bnbOutWei: bigint) {
  const res = await getQuote(
    bridgeInQuote({
      dry: true,
      now: Date.now(),
      bnbOutWei,
      oneTimeBscAddress: newOneTimeKey().address,
      zcashRefundTo: throwawayTransparentAddress(network.network),
    }),
  );
  return { zecIn: res.amountIn, seconds: res.seconds };
}
