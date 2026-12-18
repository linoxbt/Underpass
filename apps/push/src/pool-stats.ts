import { depositRatePerDay, type PoolDepositEvent } from "@underpass/core";

export type PoolStats = { total: number; month: number; rate: number; at: number };

/** The landing page's numbers for one asset: all deposits, the last 30 days, and the daily rate. */
export function poolStats(
  deposits: readonly PoolDepositEvent[],
  asset: string,
  now: number,
): PoolStats {
  const a = asset.toLowerCase();
  const same = deposits.filter((d) => d.asset.toLowerCase() === a);
  return {
    total: same.length,
    month: same.filter((d) => d.timestamp > now - 30 * 86_400).length,
    rate: depositRatePerDay(deposits, asset, now),
    at: now,
  };
}
