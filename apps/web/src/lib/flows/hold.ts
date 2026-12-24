import {
  checkPayoutIntent,
  PAYOUT_INTENT_MARGIN_MS,
  QUOTE_DEADLINE_MS,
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
 * How long a release waits for the rate to come back above the floor. After that it takes
 * a wider floor, so a small dip can't keep the funds in the private account for good, but a
 * broken quote still can't take most of them.
 */
export const HOLD_FLOOR_PATIENCE_MS = 24 * 3600_000;

/** How far below the agreed amount a release may land once the patience has run out. */
export const HOLD_LATE_FLOOR_BPS = 1500n;

/** The least a release may deliver after the patience: the agreed amount, less 15%. */
export function holdLateFloor(agreed: bigint): bigint {
  return agreed - (agreed * HOLD_LATE_FLOOR_BPS) / 10_000n;
}

/** Whether a release that came in below the floor should still wait for a better rate. */
export function holdFloorApplies(payoutAt: number | undefined, now = Date.now()): boolean {
  return now - (payoutAt ?? now) < HOLD_FLOOR_PATIENCE_MS;
}

export type HeldPayout = { depositAddress: string; intentHash: string; amountOut: bigint };

/**
 * Time past a payout quote's deadline before an intent signed for it is taken as dead. An
 * intent that stays valid longer than this is refused before it is signed.
 */
export const PAYOUT_EXPIRY_MARGIN_MS = PAYOUT_INTENT_MARGIN_MS;

/** When a payout quote stops being payable: its deadline, and never before the one asked for. */
export function quoteEnd(quotedAt: number, deadline?: string): number {
  const parsed = deadline ? Date.parse(deadline) : NaN;
  return Math.max(quotedAt + QUOTE_DEADLINE_MS, Number.isFinite(parsed) ? parsed : 0);
}

/** Basis points a ZEC-to-ZEC payout may lose beyond 1Click's flat fee before it waits. */
export const HOLD_OUT_FLOOR_BPS = 100n;

/** The least ZEC a ZEC-to-ZEC payout may deliver: the amount, less two flat fees and 1%. */
export function holdOutFloor(held: bigint, bps: bigint = HOLD_OUT_FLOOR_BPS): bigint {
  const floor = held - 2n * ZEC_PAYOUT_FEE_ZAT - (held * bps) / 10_000n;
  return floor > 0n ? floor : 0n;
}

/**
 * Whether a payout quoted earlier could still land. After a reload its intent may have been
 * submitted with the answer lost, and 1Click can execute it until the quote's deadline. A new
 * quote and intent before then could pay the same person twice. After the deadline, a late
 * intent is refunded to the private account, so quoting again is safe.
 *
 * Without a recorded deadline the quote is taken to run for {@link QUOTE_DEADLINE_MS}, which
 * Underpass asks for in every payout quote.
 */
export function payoutMaySettle(
  quotedAt: number | undefined,
  now = Date.now(),
  deadline?: string,
): boolean {
  if (quotedAt === undefined) return false;
  return now < quoteEnd(quotedAt, deadline) + PAYOUT_EXPIRY_MARGIN_MS;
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
  /** Saves the deposit address, the quote's deadline and its amount before anything is signed. */
  onQuoted: (
    depositAddress: string,
    deadline: string | undefined,
    amountOut: bigint,
  ) => Promise<void>;
}): Promise<HeldPayout> {
  const { key, account, amount, attempts } = opts;
  if (attempts >= MAX_PAYOUT_ATTEMPTS) {
    throw new Error(
      `The payout failed ${String(attempts)} times. The ZEC is still in the private account ` +
        `${account}; retry later.`,
    );
  }
  if (amount <= ZEC_PAYOUT_FEE_ZAT) throw new Error("The held ZEC does not cover 1Click's fee.");

  const quotedAt = Date.now();
  const q = await getQuote(opts.quote);
  if (!q.depositAddress) throw new Error("1Click returned no deposit address for the payout.");
  // On 1Click's guaranteed minimum, not its quoted amount: the swap may settle down to it.
  if (opts.minOut !== undefined && q.minAmountOut < opts.minOut) {
    throw new HoldBelowFloor(q.amountOut, opts.minOut);
  }
  await opts.onQuoted(q.depositAddress, q.deadline, q.amountOut);

  const payload = await generatePayoutIntent(q.depositAddress, account);
  checkPayoutIntent(payload, {
    signerId: account,
    depositAddress: q.depositAddress,
    maxAmount: amount,
    now: Date.now(),
    quoteDeadline: quoteEnd(quotedAt, q.deadline),
  });
  const signature = await oneTimeAccount(key).signMessage({ message: payload });
  const intentHash = await submitPayoutIntent(payload, encodeErc191Signature(signature));
  return { depositAddress: q.depositAddress, intentHash, amountOut: q.amountOut };
}
