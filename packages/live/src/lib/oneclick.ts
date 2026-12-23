import {
  ApiError,
  OneClickService,
  OpenAPI,
  QuoteRequest,
  type QuoteResponse,
} from "@defuse-protocol/one-click-sdk-typescript";

/** 1Click asset ids, from GET /v0/tokens. The "(DEPRECATED)" HOT-bridge variants are avoided. */
export const ASSETS = {
  bnb: "nep141:bnb.omdep.near",
  zec: "nep141:zec.omft.near",
} as const;

/** Configures the SDK's global client. Without a key, quotes carry an extra 0.25% fee. */
export function configureOneClick(baseUrl: string, apiKey: string | undefined): void {
  OpenAPI.BASE = baseUrl;
  OpenAPI.HEADERS = apiKey ? { "X-API-Key": apiKey } : {};
}

export type QuoteOutcome =
  { ok: true; response: QuoteResponse } | { ok: false; status: number | null; message: string };

type DryQuoteInput = Omit<QuoteRequest, "dry" | "deadline" | "slippageTolerance"> &
  Partial<Pick<QuoteRequest, "slippageTolerance">>;

/** A dry quote: priced and validated, but no deposit address is issued, so nothing can be sent. */
export async function dryQuote(input: DryQuoteInput): Promise<QuoteOutcome> {
  const request: QuoteRequest = {
    slippageTolerance: 100,
    ...input,
    dry: true,
    deadline: new Date(Date.now() + 10 * 60_000).toISOString(),
  };
  try {
    return { ok: true, response: await OneClickService.getQuote(request) };
  } catch (error) {
    if (error instanceof ApiError) {
      const body = error.body as { message?: unknown } | undefined;
      const message = typeof body?.message === "string" ? body.message : JSON.stringify(error.body);
      return { ok: false, status: error.status, message };
    }
    return {
      ok: false,
      status: null,
      message: error instanceof Error ? error.message : String(error),
    };
  }
}

/** The quote fields worth keeping as evidence; drops signatures and correlation ids. */
export function summarizeQuote(response: QuoteResponse): Record<string, unknown> {
  const { quote, quoteRequest } = response;
  return {
    swapType: quoteRequest.swapType,
    depositType: quoteRequest.depositType,
    recipientType: quoteRequest.recipientType,
    confidentiality: quoteRequest.confidentiality ?? "(not echoed)",
    amountIn: quote.amountInFormatted,
    amountInUsd: quote.amountInUsd,
    amountOut: quote.amountOutFormatted,
    amountOutUsd: quote.amountOutUsd,
    minAmountOut: quote.minAmountOut,
    timeEstimateSeconds: quote.timeEstimate,
    depositAddressIssued: quote.depositAddress !== undefined,
  };
}

export { QuoteRequest };
