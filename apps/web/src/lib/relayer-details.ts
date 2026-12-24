import { isAddressEqual, type Address } from "viem";
import { network } from "./network";

/** The relayer's fee for BNB, in basis points, shown until its own details answer. */
export const FALLBACK_RELAYER_FEE_BPS = 10;

/*
 * The relayer's public details, without the Privacy Pools SDK, so pages that only show the
 * fee (the landing page) don't load the SDK. relayer.ts turns them into the SDK's form.
 */

type RelayerDetails = { chains: ({ id: number } & Record<string, unknown>)[] };

/** A relayer call that hangs must not hold the pool account's lock. */
const RELAYER_TIMEOUT_MS = 30_000;

let cached: Promise<Record<string, unknown>> | undefined;

/** This chain's entry in the relayer's `/v1/details`, contracts checked; cached for the page's life. */
export function relayerChain(): Promise<Record<string, unknown>> {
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
    return chain;
  })().catch((e: unknown) => {
    cached = undefined;
    throw e;
  });
  return cached;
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
  const chain = await relayerChain();
  const assets = (chain as { assets?: { address: string; feeBPS?: string }[] }).assets;
  const native = assets?.find((a) => /^0xe{40}$/i.test(a.address));
  const bps = native?.feeBPS === undefined ? NaN : Number(native.feeBPS);
  return Number.isFinite(bps) ? bps : null;
}

/**
 * The largest note the relayer swaps on withdraw, in wei, or null when it swaps nothing on
 * this chain. Falls back to the network's floor when its details leave the limit out.
 */
export async function swapLimitWei(): Promise<bigint | null> {
  const pools = network.privacyPools;
  if (!pools?.usdt) return null;
  const chain = (await relayerChain()) as { swapsSupported?: boolean; maxSwapValueWei?: string };
  if (chain.swapsSupported === false) return null;
  try {
    return chain.maxSwapValueWei === undefined
      ? pools.maxSwapValueWei
      : BigInt(chain.maxSwapValueWei);
  } catch {
    return pools.maxSwapValueWei;
  }
}
