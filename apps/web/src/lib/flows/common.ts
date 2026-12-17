import type { Transfer } from "@underpass/core";
import {
  createPublicClient,
  createWalletClient,
  http,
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

export async function waitForReceipt(hash: Hex) {
  return publicClient.waitForTransactionReceipt({ hash, timeout: 180_000 });
}

export function errorMessage(e: unknown): string {
  if (e instanceof Error) return e.message.split("\n")[0] ?? e.message;
  return String(e);
}

export const SECOND = 1000;
export const MINUTE = 60 * SECOND;
