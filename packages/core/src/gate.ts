import { ANONYMITY_GATE_DEFAULTS } from "./pool";

export type GateRule = { minLaterDeposits: number; minAgeSeconds: number };

export type GateStatus = {
  ready: boolean;
  laterDeposits: number;
  ageSeconds: number;
  /** Later deposits still needed; 0 when that part is met. */
  depositsNeeded: number;
  /** Seconds still needed; 0 when that part is met. */
  secondsNeeded: number;
};

/** A pool deposit as the ASP event snapshot reports it. Timestamps are unix seconds. */
export type PoolDepositEvent = { asset: string; timestamp: number };

/**
 * Counts deposits of the same asset made after a note. Privacy Pools v2 has no fixed
 * denominations, so every later deposit of the asset counts toward the anonymity set.
 */
export function countLaterDeposits(
  deposits: readonly PoolDepositEvent[],
  asset: string,
  after: number,
): number {
  const a = asset.toLowerCase();
  return deposits.filter((d) => d.asset.toLowerCase() === a && d.timestamp > after).length;
}

export function evaluateGate(
  depositedAt: number,
  laterDeposits: number,
  now: number,
  rule: GateRule = ANONYMITY_GATE_DEFAULTS,
): GateStatus {
  const ageSeconds = Math.max(0, now - depositedAt);
  const depositsNeeded = Math.max(0, rule.minLaterDeposits - laterDeposits);
  const secondsNeeded = Math.max(0, rule.minAgeSeconds - ageSeconds);
  return {
    ready: depositsNeeded === 0 && secondsNeeded === 0,
    laterDeposits,
    ageSeconds,
    depositsNeeded,
    secondsNeeded,
  };
}

/** Deposits a day over the window ending at `now`; used to estimate the wait. */
export function depositRatePerDay(
  deposits: readonly PoolDepositEvent[],
  asset: string,
  now: number,
  windowDays = 30,
): number {
  const since = now - windowDays * 86_400;
  return countLaterDeposits(deposits, asset, since) / windowDays;
}

/**
 * Rough seconds until the gate opens at the given deposit rate, or null when the pool
 * shows no deposits in the window and no estimate is honest.
 */
export function estimateGateWait(status: GateStatus, ratePerDay: number): number | null {
  if (status.ready) return 0;
  if (status.depositsNeeded === 0) return status.secondsNeeded;
  if (ratePerDay <= 0) return null;
  const forDeposits = Math.ceil((status.depositsNeeded / ratePerDay) * 86_400);
  return Math.max(forDeposits, status.secondsNeeded);
}
