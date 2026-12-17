import {
  OneClickService,
  OpenAPI,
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
