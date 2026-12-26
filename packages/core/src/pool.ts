/** ASP review states a deposit goes through. A rejected note can only be ragequit. */
export const ASP_STATES = ["PENDING", "ACTIVE", "REJECTED"] as const;
export type AspState = (typeof ASP_STATES)[number];

/**
 * Anonymity-set gate: a note is spent only after enough later deposits of the same asset
 * and enough time. Privacy Pools v2 has no fixed denominations, so every later deposit of
 * the asset at least as large counts. K = 5 is Underpass's own choice, not a figure from 0xbow: the BNB
 * pool took 0.77 deposits a day on Dec 17, 2026, so K = 5 waits about a week (K = 20 would
 * wait about 27 days).
 */
export const ANONYMITY_GATE_DEFAULTS = {
  minLaterDeposits: 5,
  minAgeSeconds: 24 * 60 * 60,
} as const;

/**
 * The shorter rule Keep starts with. Replayed over the 30 days to Dec 26, 2026, a 0.02 BNB
 * deposit left the pool after about 20 hours under it, against 5.7 days under the full rule.
 * Someone else has always deposited in between, but fewer people have.
 */
export const STANDARD_WAIT = {
  minLaterDeposits: 1,
  minAgeSeconds: 6 * 60 * 60,
} as const;
