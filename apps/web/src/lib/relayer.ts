import { relayerInfoFromDetails } from "@0xbow/privacy-pools-v2-sdk";
import { parseRelayerFeeQuote, RelayerQuoteError } from "@underpass/core";
import { isAddressEqual, type Address } from "viem";
import { network } from "./network";

type RelayerDetails = { chains: ({ id: number } & Record<string, unknown>)[] };
type RelayerInfo = ReturnType<typeof relayerInfoFromDetails>;
type ChainDetails = Parameters<typeof relayerInfoFromDetails>[1];

/** A relayer call that hangs must not hold the pool account's lock. */
const RELAYER_TIMEOUT_MS = 30_000;

let cached: Promise<{ info: RelayerInfo; details: ChainDetails }> | undefined;

/**
 * The 0xbow relayer as the SDK needs it. Its signer and processor come from its own
 * `/v1/details`, so nothing is hand-copied; the result is cached for the page's life.
 */
export function loadRelayer() {
  cached ??= (async () => {
    const pools = network.privacyPools;
    if (!pools) throw new Error(network.unavailable.privacyPools ?? "Privacy Pools unavailable");
    const res = await fetch(`${pools.relayerUrl}/v1/details`, {
      signal: AbortSignal.timeout(RELAYER_TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`Relayer details: HTTP ${String(res.status)}`);
    const body = (await res.json()) as RelayerDetails;
    const chain = body.chains.find((c) => c.id === network.bsc.id);
    if (!chain) throw new Error(`The relayer does not serve chain ${String(network.bsc.id)}`);
    // The relayer names its own contracts. A compromised or misconfigured relayer could point
    // the SDK at a different relay contract; refuse any that differ from the pinned ones.
    pinnedContracts(chain);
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

/** Throws unless the relayer's contracts are exactly the ones pinned in the network config. */
export function pinnedContracts(chain: Record<string, unknown>): void {
  const pools = network.privacyPools;
  if (!pools) return;
  const got = (chain.contracts ?? {}) as Record<string, unknown>;
  const want: Record<string, Address> = {
    entrypoint: pools.contracts.entrypoint,
    relay: pools.contracts.privacyPoolRelay,
  };
  for (const [name, address] of Object.entries(want)) {
    const value = got[name];
    if (typeof value !== "string" || !isAddressEqual(value as Address, address)) {
      throw new Error(
        `The relayer's ${name} contract (${String(value)}) is not the pinned ${address}. ` +
          "Underpass won't relay through it.",
      );
    }
  }
}

/** The relayer's fee for native BNB withdrawals, in basis points, from its own details. */
export async function relayerFeeBps(): Promise<number | null> {
  const { details } = await loadRelayer();
  const assets = (details as unknown as { assets?: { address: string; feeBPS?: string }[] }).assets;
  const native = assets?.find((a) => /^0xe{40}$/i.test(a.address));
  const bps = native?.feeBPS === undefined ? NaN : Number(native.feeBPS);
  return Number.isFinite(bps) ? bps : null;
}
