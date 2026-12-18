import {
  GenerateSwapTransferIntentRequest,
  IntentStandardEnum,
  MultiPayloadErc191,
  OneClickService,
  OpenAPI,
  SubmitSwapTransferIntentRequest,
  type GetExecutionStatusResponse,
  type QuoteRequest,
  type QuoteResponse,
} from "@defuse-protocol/one-click-sdk-typescript";
import type { OneClickStatus, QuoteBody } from "@underpass/core";
import { env } from "./env";
import { network } from "./network";

let configured = false;

/**
 * The 1Click partner key unlocks confidential quotes. In a static site it ships in the
 * bundle; anyone can read it, which costs at most the partner fee rate (see README).
 */
function configure(): void {
  if (configured) return;
  if (!network.oneClickUrl) throw new Error(network.unavailable.oneClick ?? "1Click unavailable");
  OpenAPI.BASE = network.oneClickUrl;
  if (env.NEXT_PUBLIC_ONE_CLICK_API_KEY) {
    OpenAPI.HEADERS = { "X-API-Key": env.NEXT_PUBLIC_ONE_CLICK_API_KEY };
  }
  configured = true;
}

export function hasPartnerKey(): boolean {
  return Boolean(env.NEXT_PUBLIC_ONE_CLICK_API_KEY);
}

export async function getQuote(body: QuoteBody): Promise<QuoteResponse> {
  configure();
  return OneClickService.getQuote(body as unknown as QuoteRequest);
}

export async function submitDepositTx(txHash: string, depositAddress: string): Promise<void> {
  configure();
  await OneClickService.submitDepositTx({ txHash, depositAddress });
}

export async function getStatus(depositAddress: string): Promise<{
  status: OneClickStatus;
  raw: GetExecutionStatusResponse;
}> {
  configure();
  const raw = await OneClickService.getExecutionStatus(depositAddress);
  return { status: raw.status as OneClickStatus, raw };
}

/** The destination-chain hash of a finished swap, when 1Click reports one. */
export function payoutTxHash(raw: GetExecutionStatusResponse): string | undefined {
  return raw.swapDetails?.destinationChainTxHashes?.[0]?.hash;
}

/** What a finished swap delivered, in the destination asset's base units. */
export function swapAmountOut(raw: GetExecutionStatusResponse): bigint | undefined {
  const out = raw.swapDetails?.amountOut;
  return out ? BigInt(out) : undefined;
}

/**
 * Asks 1Click for the ERC-191 intent that funds a quote from a Confidential Intents account.
 * The caller must check the payload (`checkPayoutIntent`) before signing it.
 */
export async function generatePayoutIntent(
  depositAddress: string,
  signerId: string,
): Promise<string> {
  configure();
  const { intent } = await OneClickService.generateIntent({
    type: GenerateSwapTransferIntentRequest.type.SWAP_TRANSFER,
    standard: IntentStandardEnum.ERC191,
    signerId,
    depositAddress,
  });
  if (intent.standard !== "erc191" || typeof intent.payload !== "string") {
    throw new Error("1Click returned an intent in an unexpected format.");
  }
  return intent.payload;
}

/** Submits a signed ERC-191 intent; returns the intent hash. */
export async function submitPayoutIntent(payload: string, signature: string): Promise<string> {
  configure();
  const signed: MultiPayloadErc191 = {
    standard: MultiPayloadErc191.standard.ERC191,
    payload,
    signature,
  };
  const res = await OneClickService.submitIntent({
    type: SubmitSwapTransferIntentRequest.type.SWAP_TRANSFER,
    // The SDK's generated MultiPayload union only names NEP-413; the API takes ERC-191 too.
    signedData: signed as unknown as SubmitSwapTransferIntentRequest["signedData"],
  });
  return res.intentHash;
}
