import type { PoolDepositEvent } from "@underpass/core";
import { hexToBigInt, type Hex } from "viem";
import { network } from "./network";

type SnapshotDeposit = {
  txHash: Hex;
  depositAddress: string;
  outputCommitment: string;
  depositedValue: string;
  blockNumber: string;
  blockTimestamp: string;
  asset: string;
};

type Snapshot = { snapshotBlockNumber: string; generatedAt: string; deposits: SnapshotDeposit[] };

export type PoolDeposit = PoolDepositEvent & {
  commitment: bigint;
  value: bigint;
  txHash: Hex;
  blockNumber: bigint;
};

export type PoolActivity = {
  deposits: PoolDeposit[];
  generatedAt: string;
  snapshotBlock: bigint;
};

const TTL_MS = 60_000;
let cache: { at: number; value: Promise<PoolActivity> } | undefined;

/**
 * Every pool deposit, from the ASP's public event snapshot. The anonymity gate and the
 * privacy receipt count from this, so no archive RPC is needed (Phase 1 finding).
 */
export function loadPoolActivity(): Promise<PoolActivity> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.value;
  const value = (async () => {
    const pools = network.privacyPools;
    if (!pools) throw new Error(network.unavailable.privacyPools ?? "Privacy Pools unavailable");
    const url = `${pools.aspUrl}/${String(network.bsc.id)}/public/event-snapshot/payload?entrypoint=${pools.contracts.entrypoint}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`ASP snapshot: HTTP ${String(res.status)}`);
    const snap = (await res.json()) as Snapshot;
    return {
      generatedAt: snap.generatedAt,
      snapshotBlock: BigInt(snap.snapshotBlockNumber),
      deposits: snap.deposits.map((d) => ({
        asset: d.asset,
        commitment: BigInt(d.outputCommitment),
        value: BigInt(d.depositedValue),
        txHash: d.txHash,
        blockNumber: BigInt(d.blockNumber),
        timestamp: Math.floor(Date.parse(d.blockTimestamp) / 1000),
      })),
    };
  })();
  cache = { at: Date.now(), value };
  value.catch(() => (cache = undefined));
  return value;
}

/** The deposit that created a note, matched on its commitment (hex in the SDK, decimal in the ASP). */
export function findDeposit(activity: PoolActivity, commitment: Hex | bigint) {
  const want = typeof commitment === "bigint" ? commitment : hexToBigInt(commitment);
  return activity.deposits.find((d) => d.commitment === want);
}
