import { relayerInfoFromDetails } from "@0xbow/privacy-pools-v2-sdk";
import { network } from "./network";

type RelayerDetails = { chains: ({ id: number } & Record<string, unknown>)[] };
type RelayerInfo = ReturnType<typeof relayerInfoFromDetails>;
type ChainDetails = Parameters<typeof relayerInfoFromDetails>[1];

let cached: Promise<{ info: RelayerInfo; details: ChainDetails }> | undefined;

/**
 * The 0xbow relayer as the SDK needs it. Its signer and processor come from its own
 * `/v1/details`, so nothing is hand-copied; the result is cached for the page's life.
 */
export function loadRelayer() {
  cached ??= (async () => {
    const pools = network.privacyPools;
    if (!pools) throw new Error(network.unavailable.privacyPools ?? "Privacy Pools unavailable");
    const res = await fetch(`${pools.relayerUrl}/v1/details`);
    if (!res.ok) throw new Error(`Relayer details: HTTP ${String(res.status)}`);
    const body = (await res.json()) as RelayerDetails;
    const chain = body.chains.find((c) => c.id === network.bsc.id);
    if (!chain) throw new Error(`The relayer does not serve chain ${String(network.bsc.id)}`);
    const details = chain as unknown as ChainDetails;
    return {
      info: relayerInfoFromDetails({ url: pools.relayerUrl, name: "0xbow" }, details),
      details,
    };
  })().catch((e: unknown) => {
    cached = undefined;
    throw e;
  });
  return cached;
}
