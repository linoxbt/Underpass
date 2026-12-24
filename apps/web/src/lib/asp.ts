import {
  publiclyExitedDeposits,
  type PoolDepositEvent,
  type SnapshotExitRow,
} from "@underpass/core";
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

type SnapshotLeaf = { leaf: string | null; leafIndex: string | null };

type Snapshot = {
  snapshotBlockNumber: string;
  generatedAt: string;
  deposits: SnapshotDeposit[];
  ragequits?: SnapshotExitRow[];
  leaves?: SnapshotLeaf[];
  keystoreLeaves?: SnapshotLeaf[];
};

/** A leaf cache the SDK can start from, in its own format: 32-byte hex, index-aligned. */
export type LeafSeed = { toBlock: bigint; leaves: Hex[] };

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
  /** The pool's state tree and keystore tree up to `snapshotBlock`, when the ASP sent them whole. */
  seeds: { state: LeafSeed | undefined; keystore: LeafSeed | undefined };
};

/**
 * Turns snapshot leaf rows into an SDK leaf seed, or nothing if any row is missing or out of
 * place: a seed with a gap would build the wrong tree, and without one the SDK reads the chain.
 */
export function leafSeed(rows: SnapshotLeaf[] | undefined, toBlock: bigint): LeafSeed | undefined {
  if (!rows) return undefined;
  const leaves: Hex[] = [];
  for (const [i, row] of rows.entries()) {
    if (row.leaf === null || row.leafIndex === null) return undefined;
    let index: bigint, value: bigint;
    try {
      index = BigInt(row.leafIndex);
      value = BigInt(row.leaf);
    } catch {
      return undefined;
    }
    if (index !== BigInt(i) || value < 0n || value >= 2n ** 256n) return undefined;
    leaves.push(`0x${value.toString(16).padStart(64, "0")}`);
  }
  return { toBlock, leaves };
}

const TTL_MS = 60_000;
const SNAPSHOT_TIMEOUT_MS = 60_000;
let cache: { at: number; value: Promise<unknown> } | undefined;
/** The last full snapshot and its ETag: an unchanged snapshot answers 304 and isn't re-sent. */
let lastGood: { etag: string; raw: unknown } | undefined;
/** Each snapshot is parsed once, however many readers ask. */
const parsed = new WeakMap<object, PoolActivity>();

/**
 * The ASP's public event snapshot as it sent it, cached for a minute and shared by every
 * reader on the page (Trace reads its raw rows), so the megabyte is downloaded once.
 */
export function loadRawSnapshot(opts: { fresh?: boolean } = {}): Promise<unknown> {
  if (!opts.fresh && cache && Date.now() - cache.at < TTL_MS) return cache.value;
  const value = (async () => {
    const pools = network.privacyPools;
    if (!pools) throw new Error(network.unavailable.privacyPools ?? "Privacy Pools unavailable");
    const url = `${pools.aspUrl}/${String(network.bsc.id)}/public/event-snapshot/payload?entrypoint=${pools.contracts.entrypoint}`;
    // The snapshot is built live and runs to about a megabyte; a hung request must not stall
    // the runner, which waits on it.
    const prev = lastGood;
    const res = await fetch(url, {
      signal: AbortSignal.timeout(SNAPSHOT_TIMEOUT_MS),
      ...(prev ? { headers: { "if-none-match": prev.etag } } : {}),
    });
    if (res.status === 304 && prev) return prev.raw;
    if (!res.ok) throw new Error(`ASP snapshot: HTTP ${String(res.status)}`);
    const raw: unknown = await res.json();
    const etag = res.headers.get("etag");
    lastGood = etag ? { etag, raw } : undefined;
    return raw;
  })();
  cache = { at: Date.now(), value };
  value.catch(() => (cache = undefined));
  return value;
}

/**
 * Every pool deposit, from the ASP's public event snapshot. The anonymity gate and the
 * privacy receipt count from this, so no archive RPC is needed (checked Dec 17, 2026). Its tree
 * leaves also seed each pool session, so the SDK reads only recent blocks from the chain.
 */
export async function loadPoolActivity(opts: { fresh?: boolean } = {}): Promise<PoolActivity> {
  const raw = (await loadRawSnapshot(opts)) as Snapshot;
  let activity = parsed.get(raw);
  if (!activity) {
    activity = parseSnapshot(raw);
    parsed.set(raw, activity);
  }
  return activity;
}

function parseSnapshot(snap: Snapshot): PoolActivity {
  const snapshotBlock = BigInt(snap.snapshotBlockNumber);
  // A ragequit names the deposit it exits; such a deposit hides no one, so counts skip it.
  const exited = publiclyExitedDeposits(snap.deposits, snap.ragequits ?? []);
  return {
    generatedAt: snap.generatedAt,
    snapshotBlock,
    seeds: {
      state: leafSeed(snap.leaves, snapshotBlock),
      keystore: leafSeed(snap.keystoreLeaves, snapshotBlock),
    },
    deposits: snap.deposits.map((d) => ({
      asset: d.asset,
      commitment: BigInt(d.outputCommitment),
      value: BigInt(d.depositedValue),
      txHash: d.txHash,
      blockNumber: BigInt(d.blockNumber),
      timestamp: Math.floor(Date.parse(d.blockTimestamp) / 1000),
      exited: exited.has(d.outputCommitment),
    })),
  };
}

/** The deposit that created a note, matched on its commitment (hex in the SDK, decimal in the ASP). */
export function findDeposit(activity: PoolActivity, commitment: Hex | bigint) {
  const want = typeof commitment === "bigint" ? commitment : hexToBigInt(commitment);
  return activity.deposits.find((d) => d.commitment === want);
}
