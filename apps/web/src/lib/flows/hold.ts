import {
  checkPayoutIntent,
  encodeErc191Signature,
  type QuoteBody,
  ZEC_PAYOUT_FEE_ZAT,
} from "@underpass/core";
import { oneTimeAccount, type OneTimeKey } from "../keys";
import { generatePayoutIntent, getQuote, submitPayoutIntent } from "../oneclick";

/** A payout that fails this many times stops and asks the user, rather than looping. */
export const MAX_PAYOUT_ATTEMPTS = 3;

/** 1Click statuses that mean a payout's funding intent has landed and is being worked on. */
export const IN_FLIGHT: ReadonlySet<string> = new Set([
  "KNOWN_DEPOSIT_TX",
  "INCOMPLETE_DEPOSIT",
  "PROCESSING",
]);

/** A uniform draw in [0, 1) from the browser's cryptographic source. */
export function secureRandom01(): number {
  const [n] = crypto.getRandomValues(new Uint32Array(1));
  return (n ?? 0) / 2 ** 32;
}

/** A release quote below the floor the user agreed to; nothing was signed. */
export class HoldBelowFloor extends Error {
  constructor(
    readonly amountOut: bigint,
    readonly minOut: bigint,
  ) {
    super("1Click's quote for the release is below the amount you agreed to.");
    this.name = "HoldBelowFloor";
  }
}

/**
 * How long a release waits for the rate to come back above the floor. After that it goes
 * at the market rate, so the funds never sit in the private account indefinitely.
 */
export const HOLD_FLOOR_PATIENCE_MS = 24 * 3600_000;

/** Whether a release that came in below the floor should still wait for a better rate. */
export function holdFloorApplies(payoutAt: number | undefined, now = Date.now()): boolean {
  return now - (payoutAt ?? now) < HOLD_FLOOR_PATIENCE_MS;
}

export type HeldPayout = { depositAddress: string; intentHash: string; amountOut: bigint };

/**
 * After a reload, a payout quoted this recently may have had its intent submitted with the
 * answer lost: 1Click can take a little while to show it. Wait that long before quoting again.
 */
export const PAYOUT_SETTLE_MS = 5 * 60_000;

export function payoutMaySettle(quotedAt: number | undefined, now = Date.now()): boolean {
  return quotedAt !== undefined && now - quotedAt < PAYOUT_SETTLE_MS;
}

/**
 * Spends ZEC held in a Confidential Intents account with one intent signed by the one-time
 * key: quote, record the quote's deposit address (so a reload tracks it instead of paying
 * twice), check the intent 1Click built, then sign and submit it.
 */
export async function sendHeldZec(opts: {
  key: OneTimeKey;
  account: string;
  amount: bigint;
  attempts: number;
  quote: QuoteBody;
  /** The least the release may pay out; a lower quote throws {@link HoldBelowFloor}. */
  minOut?: bigint | undefined;
  /** Saves the deposit address before anything is signed. */
  onQuoted: (depositAddress: string) => Promise<void>;
}): Promise<HeldPayout> {
  const { key, account, amount, attempts } = opts;
  if (attempts >= MAX_PAYOUT_ATTEMPTS) {
    throw new Error(
      `The payout failed ${String(attempts)} times. The ZEC is still in the private account ` +
        `${account}; retry later.`,
    );
  }
  if (amount <= ZEC_PAYOUT_FEE_ZAT) throw new Error("The held ZEC does not cover 1Click's fee.");

  const q = await getQuote(opts.quote);
  if (!q.depositAddress) throw new Error("1Click returned no deposit address for the payout.");
  if (opts.minOut !== undefined && q.amountOut < opts.minOut) {
    throw new HoldBelowFloor(q.amountOut, opts.minOut);
  }
  await opts.onQuoted(q.depositAddress);

  const payload = await generatePayoutIntent(q.depositAddress, account);
  checkPayoutIntent(payload, {
    signerId: account,
    depositAddress: q.depositAddress,
    maxAmount: amount,
    now: Date.now(),
  });
  const signature = await oneTimeAccount(key).signMessage({ message: payload });
  const intentHash = await submitPayoutIntent(payload, encodeErc191Signature(signature));
  return { depositAddress: q.depositAddress, intentHash, amountOut: q.amountOut };
}
