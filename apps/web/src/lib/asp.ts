import {
  publiclyExitedDeposits,
  type PoolDepositEvent,
  type SnapshotExitRow,
} from "@underpass/core";
import { hexToBigInt, parseAbiItem, type Hex, type PublicClient } from "viem";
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

/** The pool's Deposited event, as 0xbow's PoolVault emits it. */
const DEPOSITED = parseAbiItem(
  "event Deposited(uint256 outputCommitment, address indexed asset, uint256 depositedValue, address indexed caller)",
);
/** The widest eth_getLogs range public BNB Chain RPCs answer (publicnode, checked Dec 24). */
export const LATER_DEPOSIT_LOG_RANGE = 5_000n;

/**
 * The deposits the anonymity gate counts after `dep`, as pool rows: the same filter as
 * laterDepositTimes in core (same asset, later, not taken back in public, not the user's own,
 * at least as large), oldest first.
 */
export function laterDeposits(
  activity: PoolActivity,
  dep: { asset: string; timestamp: number; value: bigint },
  own: ReadonlySet<bigint> = new Set(),
): PoolDeposit[] {
  const a = dep.asset.toLowerCase();
  return activity.deposits
    .filter(
      (d) =>
        d.asset.toLowerCase() === a &&
        d.timestamp > dep.timestamp &&
        d.exited !== true &&
        !own.has(d.commitment) &&
        d.value >= dep.value,
    )
    .sort((x, y) => x.timestamp - y.timestamp);
}

export type LaterDepositCheck = {
  /** Counted deposits the chain confirmed: same transaction, commitment and value. */
  checked: number;
  /** Counted deposits in the range read that the chain doesn't have: the ASP's list is wrong. */
  missing: PoolDeposit[];
  /** Counted deposits outside the range read, so not checked. */
  unchecked: number;
};

/**
 * Checks the newest counted deposits against the chain with one eth_getLogs on the read RPC,
 * over at most {@link LATER_DEPOSIT_LOG_RANGE} blocks ending at the newest one. The ASP's
 * snapshot is the only source for the count otherwise, so a wrong or hostile snapshot could
 * open the gate early. The range ends at a deposit anyone can see and starts from it, never
 * from the user's own deposit, so the read says nothing about which deposit is the user's.
 * Throws if the RPC refuses the read (an archive limit, say): the caller decides.
 */
export async function verifyLaterDeposits(
  counted: readonly PoolDeposit[],
  client?: Pick<PublicClient, "getLogs">,
): Promise<LaterDepositCheck> {
  if (counted.length === 0) return { checked: 0, missing: [], unchecked: 0 };
  const pools = network.privacyPools;
  if (!pools) throw new Error(network.unavailable.privacyPools ?? "Privacy Pools unavailable");
  const toBlock = counted.reduce((m, d) => (d.blockNumber > m ? d.blockNumber : m), 0n);
  const fromBlock =
    toBlock >= LATER_DEPOSIT_LOG_RANGE ? toBlock - LATER_DEPOSIT_LOG_RANGE + 1n : 0n;
  const inRange = counted.filter((d) => d.blockNumber >= fromBlock && d.blockNumber <= toBlock);
  const reader = client ?? (await import("./flows/common")).publicClient;
  const logs = await reader.getLogs({
    address: pools.contracts.poolVault,
    event: DEPOSITED,
    fromBlock,
    toBlock,
  });
  const seen = new Set(
    logs.flatMap((l) =>
      l.args.outputCommitment === undefined || l.args.depositedValue === undefined
        ? []
        : [
            `${l.transactionHash.toLowerCase()}:${l.args.outputCommitment.toString()}:${l.args.depositedValue.toString()}`,
          ],
    ),
  );
  const missing = inRange.filter(
    (d) => !seen.has(`${d.txHash.toLowerCase()}:${d.commitment.toString()}:${d.value.toString()}`),
  );
  return {
    checked: inRange.length - missing.length,
    missing,
    unchecked: counted.length - inRange.length,
  };
}
