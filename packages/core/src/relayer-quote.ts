import { z } from "zod";

/**
 * Checks on the 0xbow relayer's withdrawal quotes. The relayer's `/receive` quote takes the
 * amount the recipient should get and adds its fee on top (`amountSent = amount + fee`), so
 * spending a whole note means asking for the note value minus the fee. A fee commitment is
 * valid for about 60 seconds (measured Dec 18, 2026).
 */

/** Refuse a withdrawal whose fee is more than this share of the note: 3%. At 0.02 BNB the
 * relayer charged 0.4% (10 bps plus gas) on Dec 18, 2026, so this only trips on a gas spike
 * or a misbehaving relayer. */
export const MAX_RELAYER_FEE_BPS = 300n;

/** A fee commitment needs this long left before the proof is built and relayed. */
export const MIN_QUOTE_LIFE_TO_RELAY_MS = 25_000;

/** ...and this long when a 1Click quote still has to be fetched first. */
export const MIN_QUOTE_LIFE_TO_PREPARE_MS = 40_000;

// A JSON number past 2^53 has already lost digits, so only safe integers are taken as numbers.
const uint = z
  .union([z.string().regex(/^\d+$/), z.number().int().nonnegative().refine(Number.isSafeInteger)])
  .transform(BigInt);

const feeQuoteSchema = z.looseObject({
  feeAmount: uint,
  amountSent: uint,
  amountReceived: uint,
});

export type RelayerFeeQuote = z.infer<typeof feeQuoteSchema>;

export class RelayerQuoteError extends Error {
  constructor(
    message: string,
    /** True when asking again may succeed (an expired quote, a gas move). */
    readonly retryable: boolean,
  ) {
    super(message);
    this.name = "RelayerQuoteError";
  }
}

/** Parses an uncommitted `/v1/quote/.../receive` answer (a fee estimate). */
export function parseRelayerFeeQuote(raw: unknown): RelayerFeeQuote {
  const r = feeQuoteSchema.safeParse(raw);
  if (!r.success) throw new RelayerQuoteError("The relayer's fee quote was malformed.", true);
  if (r.data.amountSent !== r.data.amountReceived + r.data.feeAmount) {
    throw new RelayerQuoteError("The relayer's fee quote does not add up.", false);
  }
  return r.data;
}

function assertFeeWithinCap(fee: bigint, noteValue: bigint) {
  if (fee * 10_000n > noteValue * MAX_RELAYER_FEE_BPS) {
    const bps = (fee * 10_000n) / noteValue;
    throw new RelayerQuoteError(
      `The relayer wants ${(Number(bps) / 100).toFixed(2)}% of this note in fees, above the ` +
        `${(Number(MAX_RELAYER_FEE_BPS) / 100).toFixed(0)}% limit. BNB Chain gas may be high; try again later.`,
      true,
    );
  }
}

/**
 * What the recipient can receive when spending the whole note: its value minus the fee the
 * relayer quoted for receiving the full value. The fee on the smaller amount is a little lower
 * (the 10 bps part shrinks), so the committed quote fits inside the note and the leftover
 * change is a few gwei.
 */
export function withdrawAmountFor(noteValue: bigint, estimate: RelayerFeeQuote): bigint {
  if (noteValue <= 0n) throw new RelayerQuoteError("This note is empty.", false);
  assertFeeWithinCap(estimate.feeAmount, noteValue);
  const amount = noteValue - estimate.feeAmount;
  if (amount <= 0n) throw new RelayerQuoteError("The note is too small to pay the relayer.", false);
  return amount;
}

export type CommittedWithdrawQuote = {
  feeAmount: string;
  amountSent: string;
  amountReceived: string;
  feeCommitment: {
    recipient: string;
    asset: string;
    feeAmount: string;
    amountSent: string;
    amountReceived: string;
    /** Epoch ms. */
    expiration: number;
  };
};

export type WithdrawQuoteExpectation = {
  noteValue: bigint;
  /** The amount asked for (what the recipient gets). */
  amount: bigint;
  recipient: string;
  asset: string;
  now: number;
  minLifeMs: number;
};

export type CheckedWithdrawQuote = {
  fee: bigint;
  received: bigint;
  sent: bigint;
  expiresAt: number;
};

/**
 * The SDK already checks the signed routing pays our recipient and that `amountSent` is the
 * amount plus the fee. This adds what it leaves to the caller: the quote fits in the note,
 * the fee is sane, the commitment agrees with the quote, and there is time left to use it.
 */
export function checkWithdrawQuote(
  q: CommittedWithdrawQuote,
  e: WithdrawQuoteExpectation,
): CheckedWithdrawQuote {
  const c = q.feeCommitment;
  const fee = BigInt(q.feeAmount);
  const sent = BigInt(q.amountSent);
  const received = BigInt(q.amountReceived);
  if (c.recipient.toLowerCase() !== e.recipient.toLowerCase()) {
    throw new RelayerQuoteError("The relayer's quote pays a different address.", false);
  }
  if (c.asset.toLowerCase() !== e.asset.toLowerCase()) {
    throw new RelayerQuoteError("The relayer's quote is for a different asset.", false);
  }
  if (
    BigInt(c.feeAmount) !== fee ||
    BigInt(c.amountSent) !== sent ||
    BigInt(c.amountReceived) !== received
  ) {
    throw new RelayerQuoteError("The relayer's signed commitment does not match its quote.", false);
  }
  if (received !== e.amount || sent !== received + fee) {
    throw new RelayerQuoteError("The relayer quoted a different amount than was asked.", false);
  }
  assertFeeWithinCap(fee, e.noteValue);
  if (sent > e.noteValue) {
    throw new RelayerQuoteError("The relayer's fee rose since the estimate; quoting again.", true);
  }
  if (c.expiration - e.now < e.minLifeMs) {
    throw new RelayerQuoteError("The relayer's quote is about to expire; quoting again.", true);
  }
  return { fee, received, sent, expiresAt: c.expiration };
}

/**
 * Withdraw-and-swap: refuse a quote whose fee is more than this share of the note: 5%. The
 * relayer adds a gas buffer for the swap, so this sits above the plain withdrawal's cap.
 */
export const MAX_SWAP_FEE_BPS = 500n;

export type SwapQuoteExpectation = {
  noteValue: bigint;
  now: number;
  minLifeMs: number;
};

export type CheckedSwapQuote = { fee: bigint; minOut: bigint; expiresAt: number };

/**
 * What the SDK leaves to the caller on a withdraw-and-swap quote (it already checks the
 * signed routing pays our recipient in our output token and matches the swap calldata):
 * the fee is sane, the swap promises a real minimum, and there is time left to use it.
 */
export function checkSwapQuote(
  q: { feeAmount: string; minOutputAmount: string; expiration: number },
  e: SwapQuoteExpectation,
): CheckedSwapQuote {
  const fee = BigInt(q.feeAmount);
  const minOut = BigInt(q.minOutputAmount);
  if (fee < 0n || fee * 10_000n > e.noteValue * MAX_SWAP_FEE_BPS) {
    throw new RelayerQuoteError("The swap's fee is too high for this note.", false);
  }
  if (minOut <= 0n) throw new RelayerQuoteError("The swap promises no minimum output.", false);
  if (q.expiration - e.now < e.minLifeMs) {
    throw new RelayerQuoteError("The swap quote is about to expire; quoting again.", true);
  }
  return { fee, minOut, expiresAt: q.expiration };
}
