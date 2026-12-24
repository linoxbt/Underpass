import { bridgeInQuote, bridgeOutQuote, throwawayTransparentAddress } from "@underpass/core";
import { newOneTimeKey } from "./keys";
import { network } from "./network";
import { getQuote } from "./oneclick";
import { FALLBACK_RELAYER_FEE_BPS } from "./relayer-details";
import { relayerFeeBps } from "./relayer";

/** Fallback relayer fee when its details can't be read (its published value on Dec 17: 10 bps). */

/**
 * Dry quotes for the forms. Every address in them is a throwaway, never the user's own, so
 * asking for an estimate tells 1Click nothing about the user's wallets. The real addresses
 * only reach 1Click in the quote for an actual transfer.
 */
/**
 * Paid in USDT, what reaches 1Click is the USDT back out of the ppUSDT share, less the
 * relayer's fee (about 0.25% on 20 USDT, Dec 2026) and the 0.1% unwrap floor: 0.4% in all.
 */
export const USDT_ROUND_TRIP_BPS = 40n;

export async function estimateBridgeOut(amountWei: bigint, origin: "BNB" | "USDT" = "BNB") {
  const bps =
    origin === "USDT"
      ? USDT_ROUND_TRIP_BPS
      : BigInt((await relayerFeeBps().catch(() => null)) ?? FALLBACK_RELAYER_FEE_BPS);
  const swapIn = amountWei - (amountWei * bps) / 10_000n;
  const res = await getQuote(
    bridgeOutQuote({
      dry: true,
      now: Date.now(),
      amountWei: swapIn,
      zcashRecipient: throwawayTransparentAddress(network.network),
      refundTo: newOneTimeKey().address,
      origin,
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
