import { ANONYMITY_GATE_DEFAULTS, clampWaitDeposits, waitRule } from "./pool";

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
export type PoolDepositEvent = {
  asset: string;
  timestamp: number;
  commitment?: bigint;
  /** Value the note holds, in the asset's smallest unit, when the source reports it. */
  value?: bigint;
  /** It left by a public exit (a ragequit) that names it, so it hides no one. See exits.ts. */
  exited?: boolean;
};

/**
 * Counts deposits of the same asset made after a note. Privacy Pools v2 has no fixed
 * denominations, so a deposit hides a withdrawal only if it holds at least as much: with
 * `minValue`, smaller deposits are left out, since none of them could have paid it.
 * Deposits whose commitment is in `own` are the user's own and are left out: they hide the
 * user from no one, so counting them would open the gate on a crowd of one. Deposits that left
 * by a public exit are left out for the same reason: the exit names them.
 */
export function countLaterDeposits(
  deposits: readonly PoolDepositEvent[],
  asset: string,
  after: number,
  own: ReadonlySet<bigint> = new Set(),
  minValue?: bigint,
): number {
  return laterDepositTimes(deposits, asset, after, own, minValue).length;
}

/** The times of the deposits {@link countLaterDeposits} counts, oldest first. */
export function laterDepositTimes(
  deposits: readonly PoolDepositEvent[],
  asset: string,
  after: number,
  own: ReadonlySet<bigint> = new Set(),
  minValue?: bigint,
): number[] {
  const a = asset.toLowerCase();
  return deposits
    .filter(
      (d) =>
        d.asset.toLowerCase() === a &&
        d.timestamp > after &&
        d.exited !== true &&
        !(d.commitment !== undefined && own.has(d.commitment)) &&
        !(minValue !== undefined && d.value !== undefined && d.value < minValue),
    )
    .map((d) => d.timestamp)
    .sort((x, y) => x - y);
}

/**
 * When the gate opened, in Unix seconds: the later of the minimum age and the deposit that
 * completed the crowd. `null` while it is still shut. Anyone can work this out from public
 * data, which is why the release waits a further random delay after it.
 */
export function gateOpenedAt(
  depositedAt: number,
  laterTimes: readonly number[],
  rule: GateRule = ANONYMITY_GATE_DEFAULTS,
): number | null {
  const aged = depositedAt + rule.minAgeSeconds;
  if (rule.minLaterDeposits <= 0) return aged;
  const kth = laterTimes[rule.minLaterDeposits - 1];
  return kth === undefined ? null : Math.max(aged, kth);
}

/**
 * The random wait between the gate opening and the withdrawal. Without it the withdrawal
 * lands minutes after a moment any observer can compute for every deposit, which pairs them.
 */
export const RELEASE_DELAY = { minSeconds: 3_600, maxSeconds: 12 * 3_600 } as const;

/** The rule a transfer waits for: the number of deposits chosen for it, or the older fixed one. */
export function waitRuleOf(facts: { waitDeposits?: number }): GateRule {
  return facts.waitDeposits === undefined ? ANONYMITY_GATE_DEFAULTS : waitRule(facts.waitDeposits);
}

/** The random wait that goes with {@link waitRuleOf}: shorter for a wait of one deposit. */
export function releaseWindowOf(facts: { waitDeposits?: number }): {
  minSeconds: number;
  maxSeconds: number;
} {
  if (facts.waitDeposits === undefined) return RELEASE_DELAY;
  const hours = Math.min(12, 6 * clampWaitDeposits(facts.waitDeposits));
  return { minSeconds: RELEASE_DELAY.minSeconds, maxSeconds: hours * 3_600 };
}

/** A uniform draw in the release window; pass a cryptographic `random01` in [0, 1). */
export function pickReleaseDelaySeconds(
  random01: number,
  window: { minSeconds: number; maxSeconds: number } = RELEASE_DELAY,
): number {
  if (!(random01 >= 0 && random01 < 1)) throw new RangeError("random01 must be in [0, 1)");
  return window.minSeconds + Math.floor(random01 * (window.maxSeconds - window.minSeconds));
}

/**
 * Seconds still to wait after an open gate before releasing: 0 when the release may go.
 * A gate that opened before its time can be read (the deposit predates the data) counts as
 * opened at the minimum age.
 */
export function releaseWaitSeconds(
  depositedAt: number,
  laterTimes: readonly number[],
  now: number,
  delaySeconds: number,
  rule: GateRule = ANONYMITY_GATE_DEFAULTS,
): number {
  const opened = gateOpenedAt(depositedAt, laterTimes, rule) ?? depositedAt + rule.minAgeSeconds;
  return Math.max(0, opened + delaySeconds - now);
}

/** The note commitments of the user's own transfers, for `countLaterDeposits`. */
export function ownCommitments(
  transfers: readonly { facts: { noteCommitment?: string } }[],
): Set<bigint> {
  const out = new Set<bigint>();
  for (const t of transfers) {
    const c = t.facts.noteCommitment;
    if (!c) continue;
    try {
      out.add(BigInt(c));
    } catch {
      // Not a number: not a commitment this check can match.
    }
  }
  return out;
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
  minValue?: bigint,
): number {
  const since = now - windowDays * 86_400;
  return countLaterDeposits(deposits, asset, since, new Set(), minValue) / windowDays;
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
