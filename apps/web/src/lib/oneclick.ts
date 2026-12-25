import {
  ApiError,
  GenerateSwapTransferIntentRequest,
  IntentStandardEnum,
  MultiPayloadErc191,
  OneClickService,
  OpenAPI,
  SubmitSwapTransferIntentRequest,
  verifyQuoteSignature,
  type CancelablePromise,
  type OneClickQuoteResponse,
  type QuoteRequest,
} from "@defuse-protocol/one-click-sdk-typescript";
import {
  checkQuote,
  checkStatus,
  describeOneClickFailure,
  QuoteCheckError,
  type CheckedQuote,
  type CheckedStatus,
  type QuoteBody,
} from "@underpass/core";
import { network, oneClickBase } from "./network";

/**
 * The one door to 1Click. Every response is validated in core (`checkQuote`, `checkStatus`)
 * before a flow sees it, calls time out instead of hanging a step, and only failures a retry
 * can fix (network, 429, 5xx) are retried, a few times with backoff.
 */

const TIMEOUT_MS = 20_000;
const RETRY_DELAYS_MS = [1_000, 3_000];

/** A 1Click failure with plain words for the user and whether trying later may help. */
export class OneClickError extends Error {
  override name = "OneClickError";
  constructor(
    message: string,
    readonly retryable: boolean,
    readonly httpStatus: number | undefined,
    readonly detail: string | undefined,
  ) {
    super(message);
  }
}

/** 1Click refused the amount as below its minimum ("Amount is too low for bridge, try at least …"). */
export const amountTooLow = (e: unknown): boolean =>
  e instanceof OneClickError && /amount is too low/i.test(e.detail ?? "");

let configured = false;

/** Calls go through this site's proxy, which adds the partner key server-side. */
function configure(): void {
  if (configured) return;
  const base = oneClickBase();
  if (!base) throw new Error(network.unavailable.oneClick ?? "1Click unavailable");
  OpenAPI.BASE = base;
  configured = true;
}

function toOneClickError(e: unknown): OneClickError {
  if (e instanceof OneClickError) return e;
  if (e instanceof QuoteCheckError)
    return new OneClickError(e.message, false, undefined, undefined);
  const status = e instanceof ApiError ? e.status : undefined;
  const body = e instanceof ApiError ? (e.body as unknown) : undefined;
  const f = describeOneClickFailure(status, body);
  return new OneClickError(f.message, f.retryable, status, f.detail);
}

/** Cancels the SDK request if it runs past the timeout. */
function withTimeout<T>(p: CancelablePromise<T>): Promise<T> {
  const timer = setTimeout(() => p.cancel(), TIMEOUT_MS);
  return p
    .finally(() => clearTimeout(timer))
    .catch((e: unknown) => {
      if (p.isCancelled)
        throw new OneClickError("1Click took too long to answer.", true, undefined, undefined);
      throw e;
    });
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function call<T>(make: () => CancelablePromise<T>, retries = RETRY_DELAYS_MS): Promise<T> {
  configure();
  for (let attempt = 0; ; attempt++) {
    try {
      return await withTimeout(make());
    } catch (e) {
      const err = toOneClickError(e);
      const wait = retries[attempt];
      if (!err.retryable || wait === undefined) throw err;
      await sleep(wait);
    }
  }
}

/**
 * Checks a raw quote response: it must carry 1Click's ed25519 signature over the request and
 * the quote (key pinned in the SDK), and echo `body` exactly. The signature proves the quote
 * came from 1Click; the echo proves it is the quote for this request.
 */
export function acceptQuote(raw: unknown, body: QuoteBody, now: number): CheckedQuote {
  let signed = false;
  try {
    signed = verifyQuoteSignature(raw as OneClickQuoteResponse);
  } catch {
    signed = false;
  }
  if (!signed) {
    throw new OneClickError(
      "1Click's quote failed its signature check. Nothing was sent.",
      false,
      undefined,
      undefined,
    );
  }
  try {
    return checkQuote(raw, body, now);
  } catch (e) {
    throw toOneClickError(e);
  }
}

/**
 * Asks for a quote and returns it only if it is signed by 1Click and echoes `body` exactly.
 * Retrying a live quote is safe: an unused deposit address simply expires.
 */
export async function getQuote(body: QuoteBody): Promise<CheckedQuote> {
  const raw = await call(() => OneClickService.getQuote(body as unknown as QuoteRequest));
  return acceptQuote(raw, body, Date.now());
}

/** Tells 1Click about a deposit so it starts sooner; it would find it anyway, so best effort. */
export async function submitDepositTx(txHash: string, depositAddress: string): Promise<void> {
  await call(() => OneClickService.submitDepositTx({ txHash, depositAddress }));
}

/**
 * 1Click's status for a deposit address, asked through this site's proxy by POST so the
 * address stays out of URLs (and the access logs that keep them). The proxy asks 1Click.
 */
async function fetchStatus(depositAddress: string): Promise<unknown> {
  configure();
  for (let attempt = 0; ; attempt++) {
    try {
      const r = await fetch(`${OpenAPI.BASE}/v0/status`, {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({ depositAddress }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      const body: unknown = await r.json().catch(() => null);
      if (!r.ok) {
        const f = describeOneClickFailure(r.status, body);
        throw new OneClickError(f.message, f.retryable, r.status, f.detail);
      }
      return body;
    } catch (e) {
      const err =
        e instanceof Error && e.name === "TimeoutError"
          ? new OneClickError("1Click took too long to answer.", true, undefined, undefined)
          : toOneClickError(e);
      const wait = RETRY_DELAYS_MS[attempt];
      if (!err.retryable || wait === undefined) throw err;
      await sleep(wait);
    }
  }
}

export async function getStatus(depositAddress: string): Promise<CheckedStatus> {
  const raw = await fetchStatus(depositAddress);
  try {
    return checkStatus(raw);
  } catch (e) {
    throw toOneClickError(e);
  }
}

/**
 * Asks 1Click for the ERC-191 intent that funds a quote from a Confidential Intents account.
 * The caller must check the payload (`checkPayoutIntent`) before signing it.
 */
export async function generatePayoutIntent(
  depositAddress: string,
  signerId: string,
): Promise<string> {
  const { intent } = await call(() =>
    OneClickService.generateIntent({
      type: GenerateSwapTransferIntentRequest.type.SWAP_TRANSFER,
      standard: IntentStandardEnum.ERC191,
      signerId,
      depositAddress,
    }),
  );
  if (intent.standard !== "erc191" || typeof intent.payload !== "string") {
    throw new OneClickError(
      "1Click returned an intent in an unexpected format.",
      false,
      undefined,
      undefined,
    );
  }
  return intent.payload;
}

/**
 * Submits a signed ERC-191 intent; returns the intent hash. Not retried here: the caller
 * records the payout first and its tracker decides what happens next.
 */
export async function submitPayoutIntent(payload: string, signature: string): Promise<string> {
  const signed: MultiPayloadErc191 = {
    standard: MultiPayloadErc191.standard.ERC191,
    payload,
    signature,
  };
  const res = await call(
    () =>
      OneClickService.submitIntent({
        type: SubmitSwapTransferIntentRequest.type.SWAP_TRANSFER,
        // The SDK's generated MultiPayload union only names NEP-413; the API takes ERC-191 too.
        signedData: signed as unknown as SubmitSwapTransferIntentRequest["signedData"],
      }),
    [],
  );
  return res.intentHash;
}
