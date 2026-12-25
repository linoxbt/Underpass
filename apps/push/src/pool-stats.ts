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
  /**
   * The values, in wei, of deposits the rule counts (not exited by a ragequit): `recent` over
   * the last 30 days, for the wait at a given amount, and `crowd` over all time, for how many
   * deposits of at least that amount a withdrawal hides among.
   */
  recent: string[];
  crowd: string[];
  /** How many deposits each of the last 30 UTC days had, oldest first, ending on `at`'s day. */
  days: number[];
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
  const kept = same.filter((d) => d.exited !== true && d.value !== undefined);
  const wei = (list: typeof kept) => list.map((d) => String(d.value)).sort();
  const today = Math.floor(now / 86_400);
  const days = Array.from({ length: 30 }, () => 0);
  for (const d of same) {
    const i = 29 - (today - Math.floor(d.timestamp / 86_400));
    if (i >= 0 && i < 30) days[i] = (days[i] ?? 0) + 1;
  }
  return {
    total: same.length,
    month: same.filter((d) => d.timestamp > now - 30 * 86_400).length,
    rate,
    gateWait: estimateGateWait(evaluateGate(now, 0, now, ANONYMITY_GATE_DEFAULTS), rate),
    recent: wei(kept.filter((d) => d.timestamp > now - 30 * 86_400)),
    crowd: wei(kept),
    days,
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
