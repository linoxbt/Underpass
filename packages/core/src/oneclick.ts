import type { Confidentiality, DepositType, RecipientType, SwapType } from "./intents";
import { DEFAULT_CONFIDENTIALITY } from "./intents";

/** 1Click asset ids for the two sides of the bridge (non-deprecated variants). */
export const ONE_CLICK_ASSETS = {
  bnb: "nep141:bnb.omdep.near",
  /** BSC-USD (USDT) on BNB Chain, 18 decimals. */
  usdtBsc: "nep141:bnb-0x55d398326f99059ff775485246999027b3197955.omdep.near",
  zec: "nep141:zec.omft.near",
} as const;

export const DEFAULT_SLIPPAGE_BPS = 100;
/** A quote's deposit address stays valid this long; the relayer withdraws well within it. */
export const QUOTE_DEADLINE_MS = 30 * 60 * 1000;

/** The `POST /v0/quote` body, typed here so core stays free of the SDK. */
export type QuoteBody = {
  dry: boolean;
  swapType: SwapType;
  slippageTolerance: number;
  originAsset: string;
  depositType: DepositType;
  destinationAsset: string;
  amount: string;
  refundTo: string;
  refundType: "ORIGIN_CHAIN" | "INTENTS" | "CONFIDENTIAL_INTENTS";
  recipient: string;
  recipientType: RecipientType;
  deadline: string;
  confidentiality: Confidentiality;
};

type Common = { dry: boolean; now: number; slippageBps?: number };

/**
 * Bridge out: the relayer's withdrawal lands on the deposit address, so the quote is
 * EXACT_INPUT for exactly what the relayer delivers. Refunds go to a one-time BSC address
 * the browser holds, never to the user's wallet. With `hold`, ZEC goes to the user's
 * Confidential Intents account instead of straight to Zcash.
 */
export function bridgeOutQuote(
  p: Common & {
    amountWei: bigint;
    zcashRecipient: string;
    refundTo: string;
    hold?: { nearAccount: string };
    /** What the one-time address sends: BNB (default) or USDT; `amountWei` is in its units. */
    origin?: "BNB" | "USDT";
  },
): QuoteBody {
  return {
    dry: p.dry,
    swapType: "EXACT_INPUT",
    slippageTolerance: p.slippageBps ?? DEFAULT_SLIPPAGE_BPS,
    originAsset: p.origin === "USDT" ? ONE_CLICK_ASSETS.usdtBsc : ONE_CLICK_ASSETS.bnb,
    depositType: "ORIGIN_CHAIN",
    destinationAsset: ONE_CLICK_ASSETS.zec,
    amount: p.amountWei.toString(),
    refundTo: p.refundTo,
    refundType: "ORIGIN_CHAIN",
    recipient: p.hold ? p.hold.nearAccount : p.zcashRecipient,
    recipientType: p.hold ? "CONFIDENTIAL_INTENTS" : "DESTINATION_CHAIN",
    deadline: new Date(p.now + QUOTE_DEADLINE_MS).toISOString(),
    confidentiality: DEFAULT_CONFIDENTIALITY,
  };
}

/**
 * Bridge in: EXACT_OUTPUT so the one-time BSC address receives exactly the BNB it will
 * deposit plus the gas it needs; ZEC refunds go back to the user's Zcash address.
 */
export function bridgeInQuote(
  p: Common & { bnbOutWei: bigint; oneTimeBscAddress: string; zcashRefundTo: string },
): QuoteBody {
  return {
    dry: p.dry,
    swapType: "EXACT_OUTPUT",
    slippageTolerance: p.slippageBps ?? DEFAULT_SLIPPAGE_BPS,
    originAsset: ONE_CLICK_ASSETS.zec,
    depositType: "ORIGIN_CHAIN",
    destinationAsset: ONE_CLICK_ASSETS.bnb,
    amount: p.bnbOutWei.toString(),
    refundTo: p.zcashRefundTo,
    refundType: "ORIGIN_CHAIN",
    recipient: p.oneTimeBscAddress,
    recipientType: "DESTINATION_CHAIN",
    deadline: new Date(p.now + QUOTE_DEADLINE_MS).toISOString(),
    confidentiality: DEFAULT_CONFIDENTIALITY,
  };
}

/**
 * Bridge in with the hold (leg A): the user's ZEC goes into their Confidential Intents
 * account on NEAR's private shard instead of straight to BNB Chain. Same asset in and out,
 * so nothing is swapped yet; refunds go back to the user's Zcash address.
 */
export function bridgeInHoldQuote(
  p: Common & { amountZec: bigint; account: string; zcashRefundTo: string },
): QuoteBody {
  return {
    dry: p.dry,
    swapType: "EXACT_INPUT",
    slippageTolerance: p.slippageBps ?? DEFAULT_SLIPPAGE_BPS,
    originAsset: ONE_CLICK_ASSETS.zec,
    depositType: "ORIGIN_CHAIN",
    destinationAsset: ONE_CLICK_ASSETS.zec,
    amount: p.amountZec.toString(),
    refundTo: p.zcashRefundTo,
    refundType: "ORIGIN_CHAIN",
    recipient: p.account,
    recipientType: "CONFIDENTIAL_INTENTS",
    deadline: new Date(p.now + QUOTE_DEADLINE_MS).toISOString(),
    confidentiality: DEFAULT_CONFIDENTIALITY,
  };
}

/**
 * The ZEC payment into a private-shard account, with any refund paid into that same account
 * (where the one-time key can spend it) instead of to a Zcash address.
 */
export function privateDepositQuote(p: Common & { amountZec: bigint; account: string }): QuoteBody {
  return {
    ...bridgeInHoldQuote({ ...p, zcashRefundTo: p.account }),
    refundType: "CONFIDENTIAL_INTENTS",
  };
}

/**
 * Bridge in with the hold (leg B): the held ZEC, all of it, swaps to BNB on the one-time
 * address hours later. Funded by a signed intent; a refund lands back in the account.
 */
export function holdReleaseQuote(
  p: Common & { amountZec: bigint; account: string; oneTimeBscAddress: string },
): QuoteBody {
  return {
    dry: p.dry,
    swapType: "EXACT_INPUT",
    slippageTolerance: p.slippageBps ?? DEFAULT_SLIPPAGE_BPS,
    originAsset: ONE_CLICK_ASSETS.zec,
    depositType: "CONFIDENTIAL_INTENTS",
    destinationAsset: ONE_CLICK_ASSETS.bnb,
    amount: p.amountZec.toString(),
    refundTo: p.account,
    refundType: "CONFIDENTIAL_INTENTS",
    recipient: p.oneTimeBscAddress,
    recipientType: "DESTINATION_CHAIN",
    deadline: new Date(p.now + QUOTE_DEADLINE_MS).toISOString(),
    confidentiality: DEFAULT_CONFIDENTIALITY,
  };
}

/**
 * The hold's payout (leg B): spend ZEC already in the user's Confidential Intents account to
 * their Zcash address. Funded by a signed intent, not an on-chain deposit, and a refund
 * lands back in the same account so the payout can simply be tried again.
 */
export function holdPayoutQuote(
  p: Common & { amountZec: bigint; account: string; zcashRecipient: string },
): QuoteBody {
  return {
    dry: p.dry,
    swapType: "EXACT_INPUT",
    slippageTolerance: p.slippageBps ?? DEFAULT_SLIPPAGE_BPS,
    originAsset: ONE_CLICK_ASSETS.zec,
    depositType: "CONFIDENTIAL_INTENTS",
    destinationAsset: ONE_CLICK_ASSETS.zec,
    amount: p.amountZec.toString(),
    refundTo: p.account,
    refundType: "CONFIDENTIAL_INTENTS",
    recipient: p.zcashRecipient,
    recipientType: "DESTINATION_CHAIN",
    deadline: new Date(p.now + QUOTE_DEADLINE_MS).toISOString(),
    confidentiality: DEFAULT_CONFIDENTIALITY,
  };
}

/**
 * Pay a group: pay one person exactly `amountOut` (BNB or USDT, 18 decimals) on BNB Chain
 * from ZEC already in the payer's Confidential Intents account. EXACT_OUTPUT, so the payee
 * gets the amount asked; a refund lands back in the account and the payment can be retried.
 */
export function groupPayoutQuote(
  p: Common & { amountOut: bigint; token: "BNB" | "USDT"; account: string; recipient: string },
): QuoteBody {
  return {
    dry: p.dry,
    swapType: "EXACT_OUTPUT",
    slippageTolerance: p.slippageBps ?? DEFAULT_SLIPPAGE_BPS,
    originAsset: ONE_CLICK_ASSETS.zec,
    depositType: "CONFIDENTIAL_INTENTS",
    destinationAsset: p.token === "USDT" ? ONE_CLICK_ASSETS.usdtBsc : ONE_CLICK_ASSETS.bnb,
    amount: p.amountOut.toString(),
    refundTo: p.account,
    refundType: "CONFIDENTIAL_INTENTS",
    recipient: p.recipient,
    recipientType: "DESTINATION_CHAIN",
    deadline: new Date(p.now + QUOTE_DEADLINE_MS).toISOString(),
    confidentiality: DEFAULT_CONFIDENTIALITY,
  };
}

/**
 * The floor a held payout must clear, in zatoshis: 1Click's ZEC withdrawal fee. The recorded
 * quote fixture shows 32,000 zat (`withdrawFee`); the larger 64,000 (0.00064 ZEC) is kept as
 * a margin, since the fee is quoted live and can change.
 */
export const ZEC_PAYOUT_FEE_ZAT = 64_000n;

/** 1Click execution statuses, as `GET /v0/status` reports them. */
export const ONE_CLICK_STATUSES = [
  "KNOWN_DEPOSIT_TX",
  "PENDING_DEPOSIT",
  "INCOMPLETE_DEPOSIT",
  "PROCESSING",
  "SUCCESS",
  "REFUNDED",
  "FAILED",
] as const;
export type OneClickStatus = (typeof ONE_CLICK_STATUSES)[number];

/** What a 1Click status means for a transfer that is in its swapping step. */
export function swapOutcome(status: OneClickStatus): "pending" | "success" | "refunded" | "failed" {
  switch (status) {
    case "SUCCESS":
      return "success";
    case "REFUNDED":
      return "refunded";
    case "FAILED":
      return "failed";
    default:
      return "pending";
  }
}
