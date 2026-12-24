import {
  ANONYMITY_GATE_DEFAULTS,
  depositRatePerDay,
  estimateGateWait,
  evaluateGate,
  poolSizes,
  type PoolDepositEvent,
  type PoolSizes,
} from "@underpass/core";

export type PoolStats = {
  total: number;
  month: number;
  rate: number;
  /**
   * Seconds the smallest deposit made now likely waits; null on a quiet pool. A larger one
   * waits longer, since only deposits at least as large count: `sizes` gives any amount's.
   */
  gateWait: number | null;
  /** Deposits by size, so the browser works out one amount's crowd without asking for it. */
  sizes: PoolSizes;
  at: number;
};

/** Pool numbers for one asset: all deposits, the last 30 days, the daily rate, the wait, sizes. */
export function poolStats(
  deposits: readonly PoolDepositEvent[],
  asset: string,
  now: number,
): PoolStats {
  const a = asset.toLowerCase();
  const same = deposits.filter((d) => d.asset.toLowerCase() === a);
  const rate = depositRatePerDay(deposits, asset, now);
  return {
    total: same.length,
    month: same.filter((d) => d.timestamp > now - 30 * 86_400).length,
    rate,
    gateWait: estimateGateWait(evaluateGate(now, 0, now, ANONYMITY_GATE_DEFAULTS), rate),
    sizes: poolSizes(deposits, asset, now),
    at: now,
  };
}

/** BNB at the top level, as the landing page reads it, with ppUSDT beside it. */
export function allPoolStats(
  deposits: readonly PoolDepositEvent[],
  assets: { bnb: string; ppUsdt: string | null },
  now: number,
): PoolStats & { ppUsdt?: PoolStats } {
  const bnb = poolStats(deposits, assets.bnb, now);
  return assets.ppUsdt ? { ...bnb, ppUsdt: poolStats(deposits, assets.ppUsdt, now) } : bnb;
}
