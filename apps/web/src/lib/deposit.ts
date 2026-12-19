import type { PendingNote, PreparedTransaction } from "@0xbow/privacy-pools-v2-sdk";
import {
  getAddress,
  hexToBigInt,
  numberToHex,
  TransactionReceiptNotFoundError,
  type Hex,
  type PublicClient,
} from "viem";
import { publicClient } from "./flows/common";
import { network } from "./network";
import { ensureKeystore, type PoolSession } from "./pools";
import type { Vault } from "./vault";
import { prepareUsdtDeposit } from "./yield";

/**
 * A Privacy Pools deposit that survives a reload or a crash at any point.
 *
 * The note's `depositSecret` is random and only the depositor ever has it; discovery finds
 * the note again from the chain but not that secret, and without it the note can't be
 * ragequit if the ASP rejects it. So the order is:
 *
 *   1. prepare (proves the deposit) and save the pending note in the vault;
 *   2. send, and save the transaction hash;
 *   3. once mined, register the note with the session (`addNotes`) and make sure the stored
 *      note carries its `depositSecret`, then persist the pool account.
 *
 * The record stays in the vault after the deposit settles, as the backup a later ragequit
 * can repair from.
 */
export type DepositRecord = {
  pendingNote: PendingNote;
  tx: PreparedTransaction;
  /**
   * A USDT deposit: the USDT approvals the wallet sends before `tx`, and the most USDT the
   * router may pull, so a re-send can check the allowance first. Absent for BNB.
   */
  usdt?: { approvals: PreparedTransaction[]; maxIn: string };
  txHash?: Hex;
  /** Signed bytes, when a one-time key sends the deposit (bridge in), kept to re-broadcast. */
  rawTx?: Hex;
};

const recordName = (transferId: string) => `deposit/${transferId}`;

export const nativeAsset = (): `0x${string}` => {
  const pools = network.privacyPools;
  if (!pools) throw new Error(network.unavailable.privacyPools ?? "Privacy Pools unavailable");
  return pools.nativeAsset;
};

export function loadDepositRecord(vault: Vault, transferId: string) {
  return vault.get<DepositRecord>(recordName(transferId));
}

/**
 * Step 1. Prepares the deposit once per transfer: a second prepare would make a different
 * note, so an existing record is returned as is.
 */
export async function prepareDeposit(
  vault: Vault,
  transferId: string,
  pool: PoolSession,
  valueWei: bigint,
): Promise<DepositRecord> {
  const existing = await loadDepositRecord(vault, transferId);
  if (existing) return existing;
  const pools = network.privacyPools;
  if (!pools) throw new Error(network.unavailable.privacyPools ?? "Privacy Pools unavailable");

  await ensureKeystore(pool);
  const prepared = await pool.prepareDeposit({
    tokenId: nativeAsset(),
    value: numberToHex(valueWei),
  });
  checkPreparedDeposit(prepared, pools.contracts.entrypoint, valueWei);
  const record: DepositRecord = { pendingNote: prepared.pendingNote, tx: prepared.depositTx };
  await vault.put(recordName(transferId), record);
  return record;
}

/**
 * Step 1 for a USDT deposit (bridge out paid in USDT): at most `budget` USDT goes in through
 * the ppUSDT router as one note of shares. Prepared once per transfer, like a BNB deposit.
 */
export async function prepareUsdtDepositRecord(
  vault: Vault,
  transferId: string,
  pool: PoolSession,
  budget: bigint,
): Promise<DepositRecord> {
  const existing = await loadDepositRecord(vault, transferId);
  if (existing) return existing;
  const prepared = await prepareUsdtDeposit(pool, budget);
  const record: DepositRecord = {
    pendingNote: prepared.pendingNote,
    tx: prepared.tx,
    usdt: { approvals: prepared.approvals, maxIn: prepared.maxUsdtIn.toString() },
  };
  await vault.put(recordName(transferId), record);
  return record;
}

/** The SDK checks this too; checking here keeps a wrong target from ever reaching a wallet. */
export function checkPreparedDeposit(
  prepared: { depositTx: PreparedTransaction; approvalTxs: unknown[]; pendingNote: PendingNote },
  entrypoint: `0x${string}`,
  valueWei: bigint,
): void {
  if (getAddress(prepared.depositTx.to) !== getAddress(entrypoint)) {
    throw new Error("The prepared deposit isn't addressed to the Privacy Pools entrypoint.");
  }
  if (hexToBigInt(prepared.depositTx.value) !== valueWei) {
    throw new Error("The prepared deposit sends a different amount than requested.");
  }
  if (prepared.approvalTxs.length > 0) {
    throw new Error("A native BNB deposit shouldn't need a token approval.");
  }
  if (!prepared.pendingNote.isOwned || hexToBigInt(prepared.pendingNote.value) !== valueWei) {
    throw new Error("The prepared note doesn't match the deposit.");
  }
  if (prepared.pendingNote.depositSecret === undefined) {
    throw new Error("The prepared note has no deposit secret; it couldn't be ragequit.");
  }
}

/** Step 2. Records the hash of the sent deposit (and its signed bytes, when we hold them). */
export async function recordDepositSent(
  vault: Vault,
  transferId: string,
  record: DepositRecord,
  txHash: Hex,
  rawTx?: Hex,
): Promise<DepositRecord> {
  const next: DepositRecord = { ...record, txHash, ...(rawTx ? { rawTx } : {}) };
  await vault.put(recordName(transferId), next);
  return next;
}

export type SettleResult =
  /** `unreachable`: the RPC failed, so whether the deposit is mined is unknown. */
  | { state: "pending"; unreachable?: true }
  | { state: "reverted" }
  | { state: "confirmed"; commitment: string; label: string; value: bigint };

export type SettleOptions = {
  /** Reads the receipt; the bridge-out deposit comes from the user's wallet, so its RPC. */
  client?: Pick<PublicClient, "getTransactionReceipt">;
  /**
   * The deposit is known to be mined (the ASP lists its commitment, and the ASP only sees
   * deposits that succeeded), so no receipt is needed.
   */
  mined?: boolean;
};

/** Step 3. Once the deposit is mined, registers the note with its deposit secret. */
export async function settleDeposit(
  pool: PoolSession,
  record: DepositRecord,
  opts: SettleOptions = {},
): Promise<SettleResult> {
  if (!record.txHash) return { state: "pending" };
  if (!opts.mined) {
    const client = opts.client ?? publicClient;
    let status: "success" | "reverted";
    try {
      ({ status } = await client.getTransactionReceipt({ hash: record.txHash }));
    } catch (e) {
      // Not mined yet, or the RPC failed: only the second is worth telling the user about.
      return e instanceof TransactionReceiptNotFoundError
        ? { state: "pending" }
        : { state: "pending", unreachable: true };
    }
    if (status !== "success") return { state: "reverted" };
  }

  // Registers the note as PENDING with its secrets; returns quietly if discovery already
  // added the same note, which is why the secret is checked afterwards.
  await pool.addNotes([{ pendingNote: record.pendingNote, txHash: record.txHash }]);
  await restoreDepositSecret(pool, record.pendingNote);
  const note = record.pendingNote;
  return {
    state: "confirmed",
    commitment: note.commitment,
    label: note.label.toString(),
    value: hexToBigInt(note.value),
  };
}

/**
 * Makes sure the session's copy of a note we deposited carries its `depositSecret`. Discovery
 * rebuilds a note without it; this puts it back from the vault record so ragequit stays
 * possible. Returns whether anything changed.
 */
export async function restoreDepositSecret(
  pool: PoolSession,
  pendingNote: PendingNote,
): Promise<boolean> {
  const secret = pendingNote.depositSecret;
  if (secret === undefined) return false;
  const account = await pool.exportAccount();
  const want = pendingNote.commitment.toLowerCase();
  const note = account.notes.find((n) => n.commitment.toLowerCase() === want);
  if (!note || note.depositSecret !== undefined) return false;
  await pool.importAccount({
    ...account,
    notes: account.notes.map((n) =>
      n.commitment.toLowerCase() === want ? { ...n, depositSecret: secret } : n,
    ),
  });
  return true;
}
