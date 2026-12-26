/** ASP review states a deposit goes through. A rejected note can only be ragequit. */
export const ASP_STATES = ["PENDING", "ACTIVE", "REJECTED"] as const;
export type AspState = (typeof ASP_STATES)[number];

/**
 * Anonymity-set gate: a note is spent only after enough later deposits of the same asset
 * and enough time. Privacy Pools v2 has no fixed denominations, so every later deposit of
 * the asset at least as large counts. This is the rule of a transfer started before the user
 * chose the number of deposits; everything newer goes by {@link waitRule}.
 */
export const ANONYMITY_GATE_DEFAULTS = {
  minLaterDeposits: 5,
  minAgeSeconds: 24 * 60 * 60,
} as const;

/** How many later deposits a user can wait for. Never none: Fast is the choice for that. */
export const WAIT_DEPOSITS = { min: 1, max: 10, start: 1 } as const;

/** Each later deposit asked for adds this much to the shortest wait, up to a day. */
const WAIT_SECONDS_EACH = 6 * 60 * 60;

/**
 * The rule for a wait of `deposits` later deposits. Replayed over the 30 days to Dec 26, 2026,
 * a 0.02 BNB deposit left the pool after about 20 hours with 1 and after 5.7 days with 5.
 */
export function waitRule(deposits: number): { minLaterDeposits: number; minAgeSeconds: number } {
  const n = clampWaitDeposits(deposits);
  return { minLaterDeposits: n, minAgeSeconds: Math.min(24 * 60 * 60, n * WAIT_SECONDS_EACH) };
}

/** `n` as a number of deposits a wait can have. */
export function clampWaitDeposits(n: number): number {
  if (!Number.isFinite(n)) return WAIT_DEPOSITS.start;
  return Math.min(WAIT_DEPOSITS.max, Math.max(WAIT_DEPOSITS.min, Math.round(n)));
}

/** The wait a new transfer starts with. */
export const DEFAULT_WAIT = waitRule(WAIT_DEPOSITS.start);
