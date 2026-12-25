import { getNetworkConfig } from "@underpass/core";

const mainnet = getNetworkConfig("mainnet");

/**
 * The relayer's fee for BNB in basis points, from its public details, or undefined when it
 * doesn't answer in time or doesn't say. Read here so a landing-page visitor's browser never
 * calls the relayer; the pool numbers are sent without it rather than not at all.
 */
export async function relayerFeeBps(
  signal: AbortSignal = AbortSignal.timeout(8_000),
  get: typeof fetch = fetch,
): Promise<number | undefined> {
  const pools = mainnet.privacyPools;
  if (!pools) return undefined;
  try {
    const res = await get(`${pools.relayerUrl}/v1/details`, { signal });
    if (!res.ok) return undefined;
    const body = (await res.json()) as {
      chains?: { id?: number; assets?: { address?: string; feeBPS?: string }[] }[];
    };
    const chain = body.chains?.find((c) => c.id === mainnet.bsc.id);
    const native = chain?.assets?.find(
      (a) => a.address?.toLowerCase() === pools.nativeAsset.toLowerCase(),
    );
    const bps = native?.feeBPS === undefined ? NaN : Number(native.feeBPS);
    return Number.isFinite(bps) && bps >= 0 ? bps : undefined;
  } catch {
    return undefined;
  }
}
