/**
 * The least ZEC a bridge out accepts, as a rate. The user sees an estimate when they start;
 * the real swap is quoted days later, after the anonymity gate. A quote below the floor is
 * not forwarded until the user accepts it, so a bad market, a pricing bug or a hostile API
 * can't silently pay out a fraction of the estimate.
 */

/** How far below the estimate a live quote may fall before the user is asked: 10%. */
export const RATE_FLOOR_TOLERANCE_BPS = 1_000n;

const ONE_BNB = 10n ** 18n;

/**
 * The floor, in zatoshi per 1 BNB, from an estimate of `zecOut` zatoshi for `swapIn` wei.
 * Returns undefined when the estimate can't define a rate.
 */
export function rateFloor(zecOut: bigint, swapIn: bigint, toleranceBps = RATE_FLOOR_TOLERANCE_BPS) {
  if (zecOut <= 0n || swapIn <= 0n || toleranceBps < 0n || toleranceBps >= 10_000n) {
    return undefined;
  }
  return (zecOut * ONE_BNB * (10_000n - toleranceBps)) / (swapIn * 10_000n);
}

/** The least ZEC (zatoshi) that `swapIn` wei must buy at `floor` zatoshi per BNB. */
export function minOutAt(swapIn: bigint, floor: bigint): bigint {
  if (swapIn <= 0n || floor <= 0n) return 0n;
  return (swapIn * floor) / ONE_BNB;
}

/** A floor at a quote the user accepts, a little under it so the next live quote passes. */
export function acceptedFloor(amountOut: bigint, swapIn: bigint): bigint | undefined {
  return rateFloor(amountOut, swapIn, 200n);
}
