import {
  ANONYMITY_GATE_DEFAULTS,
  depositRatePerDay,
  estimateGateWait,
  evaluateGate,
  type PoolDepositEvent,
} from "@underpass/core";

export type PoolStats = {
  total: number;
  month: number;
  rate: number;
  /** Seconds a deposit made now likely waits for the anonymity gate; null on a quiet pool. */
  gateWait: number | null;
  at: number;
};

/** Pool numbers for one asset: all deposits, the last 30 days, the daily rate and the gate wait. */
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
