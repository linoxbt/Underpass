import { z } from "zod";
import { ONE_CLICK_STATUSES, type OneClickStatus, type QuoteBody } from "./oneclick";

/**
 * Checks on what 1Click sends back. The one-time key forwards real funds to the deposit
 * address a quote names, so a quote is used only once it parses and echoes back exactly the
 * request Underpass sent: same assets, amount, recipient and refund address. A bug, a stale
 * cache or a tampered response that routes elsewhere is refused before anything moves.
 */

const units = z.string().regex(/^\d+$/, "an amount in base units");

const quoteSchema = z.object({
  amountIn: units,
  minAmountIn: units.optional(),
  amountOut: units,
  minAmountOut: units,
  amountInUsd: z.string().optional(),
  amountOutUsd: z.string().optional(),
  timeEstimate: z.number().nonnegative().optional(),
  depositAddress: z.string().min(1).optional(),
  depositMemo: z.string().optional(),
  deadline: z.string().optional(),
  timeWhenInactive: z.string().optional(),
  refundFee: units.optional(),
  withdrawFee: units.optional(),
});

const echoSchema = z.object({
  dry: z.boolean(),
  swapType: z.string(),
  originAsset: z.string(),
  depositType: z.string(),
  destinationAsset: z.string(),
  amount: units,
  refundTo: z.string(),
  refundType: z.string(),
  recipient: z.string(),
  recipientType: z.string(),
  slippageTolerance: z.number(),
  confidentiality: z.string().optional(),
});

const responseSchema = z.object({
  quote: quoteSchema,
  quoteRequest: echoSchema,
  signature: z.string().optional(),
  timestamp: z.string().optional(),
  correlationId: z.string().optional(),
});

export type CheckedQuote = {
  amountIn: bigint;
  amountOut: bigint;
  minAmountOut: bigint;
  /** Seconds 1Click expects the swap to take, when it says. */
  seconds: number | null;
  /** Present on every non-dry quote. */
  depositAddress: string | undefined;
  /** When the deposit address stops accepting funds, if 1Click says. */
  deadline: string | undefined;
  correlationId: string | undefined;
};

/**
 * Time a live quote must still have before its deposit address stops accepting funds. Bridge
 * out may wait up to the relayer's grace period before it forwards, so a quote that would
 * expire within that window is refused rather than funded late and refunded.
 */
export const MIN_QUOTE_LIFE_MS = 15 * 60 * 1000;

export class QuoteCheckError extends Error {
  override name = "QuoteCheckError";
}

/** EVM addresses compare case-insensitively (checksum casing); everything else exactly. */
function sameAddress(a: string, b: string): boolean {
  return /^0x[0-9a-fA-F]{40}$/.test(a) ? a.toLowerCase() === b.toLowerCase() : a === b;
}

/** Validates a `POST /v0/quote` response against the body that asked for it. */
export function checkQuote(raw: unknown, sent: QuoteBody, now: number): CheckedQuote {
  const parsed = responseSchema.safeParse(raw);
  if (!parsed.success) {
    const where = parsed.error.issues[0]?.path.join(".") ?? "response";
    throw new QuoteCheckError(`1Click sent a quote Underpass can't read (${where}).`);
  }
  const { quote: q, quoteRequest: echo, correlationId } = parsed.data;

  const mismatch = (
    [
      ["dry", echo.dry === sent.dry],
      ["swap type", echo.swapType === sent.swapType],
      ["origin asset", echo.originAsset === sent.originAsset],
      ["deposit type", echo.depositType === sent.depositType],
      ["destination asset", echo.destinationAsset === sent.destinationAsset],
      ["amount", echo.amount === sent.amount],
      ["refund address", sameAddress(echo.refundTo, sent.refundTo)],
      ["refund type", echo.refundType === sent.refundType],
      ["recipient", sameAddress(echo.recipient, sent.recipient)],
      ["recipient type", echo.recipientType === sent.recipientType],
      ["slippage", echo.slippageTolerance === sent.slippageTolerance],
      ["confidentiality", (echo.confidentiality ?? "public") === sent.confidentiality],
    ] as const
  ).find(([, ok]) => !ok);
  if (mismatch) {
    throw new QuoteCheckError(
      `1Click's quote doesn't match the request (${mismatch[0]}). Nothing was sent.`,
    );
  }

  const amountIn = BigInt(q.amountIn);
  const amountOut = BigInt(q.amountOut);
  const minAmountOut = BigInt(q.minAmountOut);
  const asked = BigInt(sent.amount);
  if (sent.swapType === "EXACT_INPUT" && amountIn !== asked) {
    throw new QuoteCheckError("1Click quoted a different input amount than requested.");
  }
  if (sent.swapType === "EXACT_OUTPUT" && amountOut !== asked) {
    throw new QuoteCheckError("1Click quoted a different output amount than requested.");
  }
  if (amountOut <= 0n || minAmountOut > amountOut) {
    throw new QuoteCheckError("1Click's quote has an impossible output amount.");
  }
  // The floor 1Click guarantees may not sit below what the requested slippage allows.
  const floor = (amountOut * BigInt(10_000 - sent.slippageTolerance)) / 10_000n;
  if (minAmountOut + 1n < floor) {
    throw new QuoteCheckError("1Click's guaranteed minimum is below the requested slippage.");
  }

  if (!sent.dry) {
    if (!q.depositAddress) throw new QuoteCheckError("1Click returned no deposit address.");
    // Underpass deposits by plain transfer; a memo it would not send means funds go unmatched.
    if (q.depositMemo)
      throw new QuoteCheckError("1Click asked for a deposit memo. Nothing was sent.");
    if (!q.deadline) throw new QuoteCheckError("1Click's quote has no deadline. Nothing was sent.");
    const end = Date.parse(q.deadline);
    if (Number.isNaN(end) || end <= now) {
      throw new QuoteCheckError("1Click's quote has already expired.");
    }
    if (end - now < MIN_QUOTE_LIFE_MS) {
      throw new QuoteCheckError("1Click's quote expires too soon to fund safely.");
    }
  }

  return {
    amountIn,
    amountOut,
    minAmountOut,
    seconds: q.timeEstimate ?? null,
    depositAddress: q.depositAddress,
    deadline: q.deadline,
    correlationId,
  };
}

const statusSchema = z.object({
  status: z.string(),
  // The quote the status is about, as 1Click stored it. Only its confidentiality is read.
  quoteResponse: z
    .looseObject({
      quoteRequest: z.looseObject({ confidentiality: z.string().optional().nullable() }).optional(),
    })
    .optional()
    .nullable()
    .catch(undefined),
  swapDetails: z
    .object({
      amountOut: units.optional().nullable(),
      destinationChainTxHashes: z
        .array(z.looseObject({ hash: z.string() }))
        .optional()
        .nullable(),
      refundedAmount: units.optional().nullable(),
    })
    .loose()
    .optional()
    .nullable(),
});

export type CheckedStatus = {
  /** A status this client doesn't know is reported as still pending. */
  status: OneClickStatus;
  known: boolean;
  amountOut: bigint | undefined;
  /** What 1Click sent back on a refund, in the origin asset's base units. */
  refundedAmount: bigint | undefined;
  payoutTxHash: string | undefined;
  /** The confidentiality of the quote 1Click ran, in its own words; undefined when not said. */
  confidentiality: string | undefined;
};

/** Validates a `GET /v0/status` response. */
export function checkStatus(raw: unknown): CheckedStatus {
  const parsed = statusSchema.safeParse(raw);
  if (!parsed.success) throw new QuoteCheckError("1Click sent a status Underpass can't read.");
  const { status, swapDetails, quoteResponse } = parsed.data;
  const known = (ONE_CLICK_STATUSES as readonly string[]).includes(status);
  const out = swapDetails?.amountOut;
  return {
    status: known ? (status as OneClickStatus) : "PROCESSING",
    known,
    amountOut: out ? BigInt(out) : undefined,
    refundedAmount: swapDetails?.refundedAmount ? BigInt(swapDetails.refundedAmount) : undefined,
    payoutTxHash: swapDetails?.destinationChainTxHashes?.[0]?.hash,
    confidentiality: /^[\w-]{1,32}$/.exec(quoteResponse?.quoteRequest?.confidentiality ?? "")?.[0],
  };
}

export type OneClickFailure = {
  /** Plain words for the user. */
  message: string;
  /** Worth trying again after a pause. */
  retryable: boolean;
  /** 1Click's own message, kept for support. */
  detail: string | undefined;
};

/** Turns a failed 1Click HTTP call into a message and whether a retry could help. */
export function describeOneClickFailure(
  httpStatus: number | undefined,
  body: unknown,
): OneClickFailure {
  const detail =
    body && typeof body === "object" && "message" in body && typeof body.message === "string"
      ? body.message
      : typeof body === "string"
        ? body
        : undefined;
  const d = detail?.toLowerCase() ?? "";
  if (httpStatus === undefined || httpStatus === 0) {
    return { message: "Couldn't reach 1Click. Check your connection.", retryable: true, detail };
  }
  if (httpStatus === 401 || httpStatus === 403) {
    return {
      // 401 or 403: the site's partner key (ONE_CLICK_API_KEY on the server) was refused.
      message: "Swap quotes are off on this site right now. Nothing was sent. Try again later.",
      retryable: false,
      detail,
    };
  }
  if (httpStatus === 429) {
    return {
      message: "1Click is rate-limiting requests; trying again shortly.",
      retryable: true,
      detail,
    };
  }
  if (httpStatus >= 500) {
    return {
      message: "1Click is having trouble right now; trying again shortly.",
      retryable: true,
      detail,
    };
  }
  if (d.includes("no liquidity") || d.includes("too low") || d.includes("amount is too")) {
    return {
      message: "1Click can't quote this amount right now. Try a larger amount.",
      retryable: false,
      detail,
    };
  }
  if (d.includes("recipient")) {
    return { message: "1Click rejected the recipient address.", retryable: false, detail };
  }
  if (d.includes("refund")) {
    return { message: "1Click rejected the refund address.", retryable: false, detail };
  }
  if (httpStatus === 404) {
    return { message: "1Click has no record of this deposit yet.", retryable: true, detail };
  }
  return {
    message: detail ? `1Click: ${detail}` : `1Click returned HTTP ${String(httpStatus)}.`,
    retryable: false,
    detail,
  };
}
