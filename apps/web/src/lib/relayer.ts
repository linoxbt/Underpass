import { relayerInfoFromDetails } from "@0xbow/privacy-pools-v2-sdk";
import { parseRelayerFeeQuote, RelayerQuoteError } from "@underpass/core";
import type { Address } from "viem";
import { network } from "./network";
import { relayerChain } from "./relayer-details";

export { pinnedContracts, relayerFeeBps } from "./relayer-details";

type RelayerInfo = ReturnType<typeof relayerInfoFromDetails>;
type ChainDetails = Parameters<typeof relayerInfoFromDetails>[1];

/** A relayer call that hangs must not hold the pool account's lock. */
const RELAYER_TIMEOUT_MS = 30_000;

/**
 * The 0xbow relayer as the SDK needs it. Its signer and processor come from its own
 * `/v1/details` (see relayer-details), so nothing is hand-copied.
 */
export async function loadRelayer(): Promise<{ info: RelayerInfo; details: ChainDetails }> {
  const pools = network.privacyPools;
  if (!pools) throw new Error(network.unavailable.privacyPools ?? "Privacy Pools unavailable");
  const details = (await relayerChain()) as unknown as ChainDetails;
  return {
    info: relayerInfoFromDetails({ url: pools.relayerUrl, name: "0xbow" }, details),
    details,
  };
}

/**
 * The relayer's fee for paying `amount` to `recipient`, without a signed commitment. Used to
 * size a whole-note withdrawal: the relayer adds its fee on top of what the recipient gets.
 */
export async function estimateRelayerFee(amount: bigint, recipient: Address) {
  const { info } = await loadRelayer();
  const pools = network.privacyPools;
  if (!pools) throw new Error(network.unavailable.privacyPools ?? "Privacy Pools unavailable");
  const res = await fetch(
    `${info.url}/v1/quote/${info.chainType}/${String(info.chainId)}/receive`,
    {
      method: "POST",
      signal: AbortSignal.timeout(RELAYER_TIMEOUT_MS),
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        asset: pools.nativeAsset,
        commit: false,
        inputs: 1,
        recipient,
        extraGas: false,
        amount: amount.toString(),
      }),
    },
  );
  if (!res.ok) {
    throw new RelayerQuoteError(`The relayer's fee quote failed: HTTP ${String(res.status)}`, true);
  }
  return parseRelayerFeeQuote(await res.json());
}
