import { bridgeInQuote, bridgeOutQuote } from "@underpass/core";
import { newOneTimeKey } from "./keys";
import { getQuote } from "./oneclick";

/** Relayer fee on BNB withdrawals, from its published details (Phase 1: 10 bps). */
export const RELAYER_FEE_BPS = 10n;

/**
 * Dry quotes for the forms. Refund and recipient addresses are throwaways, so asking
 * for an estimate tells 1Click nothing about the user's wallets.
 */
export async function estimateBridgeOut(amountWei: bigint, zcashRecipient: string) {
  const swapIn = amountWei - (amountWei * RELAYER_FEE_BPS) / 10_000n;
  const res = await getQuote(
    bridgeOutQuote({
      dry: true,
      now: Date.now(),
      amountWei: swapIn,
      zcashRecipient,
      refundTo: newOneTimeKey().address,
    }),
  );
  const q = res.quote as { amountOut: string; timeEstimate?: number };
  return { swapIn, zecOut: BigInt(q.amountOut), seconds: q.timeEstimate ?? null };
}

export async function estimateBridgeIn(bnbOutWei: bigint, zcashRefund: string) {
  const res = await getQuote(
    bridgeInQuote({
      dry: true,
      now: Date.now(),
      bnbOutWei,
      oneTimeBscAddress: newOneTimeKey().address,
      zcashRefundTo: zcashRefund,
    }),
  );
  const q = res.quote as { amountIn: string; timeEstimate?: number };
  return { zecIn: BigInt(q.amountIn), seconds: q.timeEstimate ?? null };
}
