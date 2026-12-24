import { getNetworkConfig, type PoolDepositEvent } from "@underpass/core";

type Snapshot = {
  snapshotBlockNumber: string;
  deposits: {
    asset: string;
    blockTimestamp: string;
    depositedValue: string;
    outputCommitment: string;
  }[];
  ragequits?: { commitment: string }[];
};

const mainnet = getNetworkConfig("mainnet");

export const NATIVE_ASSET = mainnet.privacyPools?.nativeAsset ?? "";
export const PPUSDT_ASSET = mainnet.privacyPools?.ppUsdt ?? null;

/** The snapshot's deposits, each marked when its owner has publicly taken it back. */
export function depositEvents(snap: Pick<Snapshot, "deposits" | "ragequits">): PoolDepositEvent[] {
  const back = new Set((snap.ragequits ?? []).map((r) => r.commitment));
  return snap.deposits.map((d) => ({
    asset: d.asset,
    timestamp: Math.floor(Date.parse(d.blockTimestamp) / 1000),
    value: BigInt(d.depositedValue),
    ...(back.has(d.outputCommitment) ? { exited: true } : {}),
  }));
}

/** Every BNB Chain pool deposit, from the ASP's public snapshot: the same data the app reads. */
export async function loadDeposits(signal?: AbortSignal): Promise<PoolDepositEvent[]> {
  const pools = mainnet.privacyPools;
  if (!pools) throw new Error("Privacy Pools has no mainnet config");
  const url = `${pools.aspUrl}/${String(mainnet.bsc.id)}/public/event-snapshot/payload?entrypoint=${pools.contracts.entrypoint}`;
  const res = await fetch(url, signal ? { signal } : {});
  if (!res.ok) throw new Error(`ASP snapshot: HTTP ${String(res.status)}`);
  const snap = (await res.json()) as Snapshot;
  return depositEvents(snap);
}
