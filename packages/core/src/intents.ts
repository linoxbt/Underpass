/** Value sets the NEAR Intents 1Click `POST /v0/quote` request accepts. */
export const SWAP_TYPES = ["EXACT_INPUT", "EXACT_OUTPUT", "FLEX_INPUT", "ANY_INPUT"] as const;
export type SwapType = (typeof SWAP_TYPES)[number];

export const DEPOSIT_TYPES = ["ORIGIN_CHAIN", "INTENTS", "CONFIDENTIAL_INTENTS"] as const;
export type DepositType = (typeof DEPOSIT_TYPES)[number];

export const RECIPIENT_TYPES = ["DESTINATION_CHAIN", "INTENTS", "CONFIDENTIAL_INTENTS"] as const;
export type RecipientType = (typeof RECIPIENT_TYPES)[number];

/**
 * `advanced` keeps the swap itself off public NEAR. It does not hide the origin-chain
 * deposit or the destination-chain payout; the pool and shielding do that.
 */
export const CONFIDENTIALITY_LEVELS = ["public", "basic", "advanced"] as const;
export type Confidentiality = (typeof CONFIDENTIALITY_LEVELS)[number];

/** Underpass always asks for the highest level. */
export const DEFAULT_CONFIDENTIALITY: Confidentiality = "advanced";
