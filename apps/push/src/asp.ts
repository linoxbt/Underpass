import {
  getNetworkConfig,
  publiclyExitedDeposits,
  type PoolDepositEvent,
  type SnapshotDepositRow,
  type SnapshotExitRow,
} from "@underpass/core";

type Snapshot = {
  snapshotBlockNumber: string;
  deposits: (SnapshotDepositRow & { blockTimestamp: string })[];
  ragequits?: SnapshotExitRow[];
};

const mainnet = getNetworkConfig("mainnet");

export const NATIVE_ASSET = mainnet.privacyPools?.nativeAsset ?? "";
export const PPUSDT_ASSET = mainnet.privacyPools?.ppUsdt ?? null;

/** Every BNB Chain pool deposit, from the ASP's public snapshot: the same data the app reads. */
export async function loadDeposits(signal?: AbortSignal): Promise<PoolDepositEvent[]> {
  const pools = mainnet.privacyPools;
  if (!pools) throw new Error("Privacy Pools has no mainnet config");
  const url = `${pools.aspUrl}/${String(mainnet.bsc.id)}/public/event-snapshot/payload?entrypoint=${pools.contracts.entrypoint}`;
  const res = await fetch(url, signal ? { signal } : {});
  if (!res.ok) throw new Error(`ASP snapshot: HTTP ${String(res.status)}`);
  const snap = (await res.json()) as Snapshot;
  // A ragequit names the deposit it exits; such a deposit hides no one, so counts skip it.
  const exited = publiclyExitedDeposits(snap.deposits, snap.ragequits ?? []);
  return snap.deposits.map((d) => ({
    asset: d.asset,
    timestamp: Math.floor(Date.parse(d.blockTimestamp) / 1000),
    value: BigInt(d.depositedValue),
    exited: exited.has(d.outputCommitment),
  }));
}
