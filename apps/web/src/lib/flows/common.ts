import { isDroppedSendError, type SignedSendCheck, type Transfer } from "@underpass/core";
import {
  createPublicClient,
  createWalletClient,
  http,
  keccak256,
  parseTransaction,
  type Address,
  type Hex,
  type PublicClient,
  type WalletClient,
} from "viem";
import { oneTimeAccount, type OneTimeKey } from "../keys";
import { network } from "../network";
import { bscRpcUrl } from "../rpc";

/** What one call to a flow's `advance` produced. */
export type Advance<T extends Transfer> = {
  transfer: T;
  /** Poll again after this many ms; absent when the next move is the user's or the flow is done. */
  waitMs?: number;
  /** Short status for the tracker while waiting, such as "3 of 5 later deposits". */
  detail?: string;
};

export const publicClient: PublicClient = createPublicClient({
  chain: network.bsc,
  transport: http(bscRpcUrl),
});

export function oneTimeWallet(key: OneTimeKey): WalletClient {
  return createWalletClient({
    account: oneTimeAccount(key),
    chain: network.bsc,
    transport: http(bscRpcUrl),
  });
}

/** BNB the one-time address keeps for gas: a plain transfer, priced at twice today's gas. */
export async function transferGasReserve(): Promise<bigint> {
  const gasPrice = await publicClient.getGasPrice();
  return gasPrice * 21_000n * 2n;
}

/**
 * Gas a one-time pool account needs for keystore registration and one deposit. Measured
 * upper bound on BSC is well under 1.5M gas; at 3x today's price this is still cents.
 */
export async function poolGasReserve(): Promise<bigint> {
  const gasPrice = await publicClient.getGasPrice();
  return gasPrice * 1_500_000n * 3n;
}

/**
 * Signs a plain BNB transfer from a one-time key without sending it. Callers save the hash
 * and bytes first and broadcast second, so a reload in between can send the same bytes again
 * instead of finding the money gone and not knowing where.
 */
export async function signTransfer(
  key: OneTimeKey,
  to: Address,
  value: bigint,
  data?: Hex,
): Promise<{ hash: Hex; raw: Hex }> {
  const wallet = oneTimeWallet(key);
  const request = await wallet.prepareTransactionRequest({
    account: oneTimeAccount(key),
    chain: network.bsc,
    to,
    value,
    ...(data ? { data } : {}),
  });
  const raw = await wallet.signTransaction(request);
  return { hash: keccak256(raw), raw };
}

/** Sends signed bytes. "Already known" and "nonce too low" mean an earlier send got there. */
export async function broadcast(raw: Hex): Promise<void> {
  try {
    await publicClient.sendRawTransaction({ serializedTransaction: raw });
  } catch (e) {
    if (/already known|nonce too low|known transaction/i.test(errorMessage(e))) return;
    throw e;
  }
}

/** Sends saved bytes again. `dropped` means the node refused them and a re-sign is safe. */
export async function rebroadcast(raw: Hex): Promise<"sent" | "dropped"> {
  try {
    await broadcast(raw);
    return "sent";
  } catch (e) {
    if (isDroppedSendError(errorMessage(e))) return "dropped";
    throw e;
  }
}

/** The check for a transfer with nothing signed yet. */
export const NOT_SIGNED: SignedSendCheck = {
  recorded: false,
  receipt: "none",
  txNonce: 0,
  pendingNonce: 0,
  latestNonce: 0,
};

/** What the chain says now about a saved signed transfer, for `resumeSignedSend`. */
export async function checkSignedSend(
  from: Address,
  hash: Hex,
  raw: Hex,
): Promise<SignedSendCheck> {
  const receipt = await publicClient.getTransactionReceipt({ hash }).catch(() => null);
  const [pendingNonce, latestNonce] = await Promise.all([
    publicClient.getTransactionCount({ address: from, blockTag: "pending" }),
    publicClient.getTransactionCount({ address: from, blockTag: "latest" }),
  ]);
  return {
    recorded: true,
    receipt: receipt ? (receipt.status === "success" ? "success" : "reverted") : "none",
    txNonce: parseTransaction(raw).nonce ?? 0,
    pendingNonce,
    latestNonce,
  };
}

export async function waitForReceipt(hash: Hex) {
  return publicClient.waitForTransactionReceipt({ hash, timeout: 180_000 });
}

export function errorMessage(e: unknown): string {
  if (e instanceof Error) return e.message.split("\n")[0] ?? e.message;
  return String(e);
}

export const SECOND = 1000;
export const MINUTE = 60 * SECOND;
