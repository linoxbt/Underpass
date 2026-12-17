import { parseEther } from "viem";

/** Smallest native BNB deposit the BNB pool accepts. */
export const MIN_BNB_DEPOSIT_WEI = parseEther("0.02");

/** Largest relayer fee the BNB pool allows on a withdrawal. */
export const MAX_BNB_RELAY_FEE_WEI = parseEther("2");

/** ASP review states a deposit goes through. A rejected note can only be ragequit. */
export const ASP_STATES = ["PENDING", "ACTIVE", "REJECTED"] as const;
export type AspState = (typeof ASP_STATES)[number];

/**
 * Anonymity-set gate: a note is spent only after enough later deposits of the same
 * denomination and enough time. K = 20 is a starting value chosen in the spec, not a
 * figure from 0xbow; tune it once the pool's deposit rate is known.
 */
export const ANONYMITY_GATE_DEFAULTS = {
  minLaterDeposits: 20,
  minAgeSeconds: 24 * 60 * 60,
} as const;
