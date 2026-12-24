import { isDroppedSendError, type SignedSendCheck, type Transfer } from "@underpass/core";
import {
  createPublicClient,
  createWalletClient,
  keccak256,
  parseTransaction,
  type Address,
  type Hex,
  type PublicClient,
  type WalletClient,
} from "viem";
import { oneTimeAccount, type OneTimeKey } from "../keys";
import { network } from "../network";
import { readTransport, walletTransport } from "../rpc";

/** What one call to a flow's `advance` produced. */
export type Advance<T extends Transfer> = {
  transfer: T;
  /** Poll again after this many ms; absent when the next move is the user's or the flow is done. */
  waitMs?: number;
  /** Short status for the tracker while waiting, such as "3 of 5 later deposits". */
  detail?: string;
  /** Transfers this step created, such as the next part of a split, for the runner to pick up. */
  created?: Transfer[];
};

export const publicClient: PublicClient = createPublicClient({
  chain: network.bsc,
  transport: readTransport,
});

/** Reads about the user's own wallet, on a different RPC provider from one-time traffic. */
export const walletPublicClient: PublicClient = createPublicClient({
  chain: network.bsc,
  transport: walletTransport,
});

export function oneTimeWallet(key: OneTimeKey): WalletClient {
  return createWalletClient({
    account: oneTimeAccount(key),
    chain: network.bsc,
    transport: readTransport,
  });
}

/**
 * The highest gas price a one-time key signs at. BNB Chain mainnet runs near 0.05 gwei, so 5
 * gwei is a hundred times that: a read RPC quoting more is wrong or hostile, and signing at
 * its price would hand the address's BNB to the block builder.
 */
export const MAX_GAS_PRICE_WEI = network.bsc.id === 56 ? 5_000_000_000n : 100_000_000_000n;
/** The most gas a plain BNB send may use: 21,000, or a little more to a delegated account. */
export const MAX_PLAIN_SEND_GAS = 100_000n;

export function checkGasPrice(gasPrice: bigint): bigint {
  if (gasPrice <= 0n || gasPrice > MAX_GAS_PRICE_WEI) {
    throw new Error(
      `The BNB Chain node quoted a gas price of ${String(Number(gasPrice) / 1e9)} gwei, above ` +
        `the ${String(Number(MAX_GAS_PRICE_WEI) / 1e9)} gwei Underpass signs at. Nothing was sent; try again later.`,
    );
  }
  return gasPrice;
}

export function checkPlainSendGas(gas: bigint): bigint {
  if (gas <= 0n || gas > MAX_PLAIN_SEND_GAS) {
    throw new Error(
      `The BNB Chain node asked for ${gas.toString()} gas for a plain send, more than ` +
        `${MAX_PLAIN_SEND_GAS.toString()}. Nothing was sent.`,
    );
  }
  return gas;
}

/** Today's gas price from the read RPC, refused above {@link MAX_GAS_PRICE_WEI}. */
export async function readGasPrice(): Promise<bigint> {
  return checkGasPrice(await publicClient.getGasPrice());
}

/** BNB the one-time address keeps for gas: a plain transfer, priced at twice today's gas. */
export async function transferGasReserve(): Promise<bigint> {
  const gasPrice = await readGasPrice();
  return gasPrice * 21_000n * 2n;
}

/**
 * Gas a one-time pool account needs for keystore registration and one deposit. Measured
 * upper bound on BSC is well under 1.5M gas; at 3x today's price this is still cents.
 */
export async function poolGasReserve(): Promise<bigint> {
  const gasPrice = await readGasPrice();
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
  fees: { gasPrice?: bigint; gas?: bigint; nonce?: number } = {},
): Promise<{ hash: Hex; raw: Hex }> {
  const wallet = oneTimeWallet(key);
  // A legacy transaction at a set price costs exactly price × gas used, so a caller that
  // checked the balance at this price knows the send can pay for itself.
  // The price and, for a plain send, the gas come from the read RPC: both are capped, so a
  // wrong or hostile node can't make the key pay its balance in fees.
  const gasPrice = checkGasPrice(fees.gasPrice ?? (await publicClient.getGasPrice()));
  if (!data && fees.gas !== undefined) checkPlainSendGas(fees.gas);
  const request = await wallet.prepareTransactionRequest({
    account: oneTimeAccount(key),
    chain: network.bsc,
    to,
    value,
    type: "legacy",
    gasPrice,
    ...(fees.gas ? { gas: fees.gas } : data ? {} : { gas: 21_000n }),
    ...(data ? { data } : {}),
    // A re-sign of dropped bytes keeps their nonce, so at most one of the two can land. Left
    // to the node, a mempool that still holds the old bytes would hand out the next nonce.
    ...(fees.nonce === undefined ? {} : { nonce: fees.nonce }),
  });
  const raw = await wallet.signTransaction(request);
  return { hash: keccak256(raw), raw };
}

/**
 * Sends signed bytes. "Already known" means the node has these bytes. "Nonce too low" means
 * the nonce is used; that is only fine if it was used by these same bytes, which the chain
 * confirms by knowing the hash.
 */
export async function broadcast(raw: Hex): Promise<void> {
  try {
    await publicClient.sendRawTransaction({ serializedTransaction: raw });
  } catch (e) {
    const msg = errorMessage(e);
    if (/already known|known transaction/i.test(msg)) return;
    if (/nonce too low/i.test(msg)) {
      const mine = await publicClient
        .getTransaction({ hash: keccak256(raw) })
        .then(() => true)
        .catch(() => false);
      if (mine) return;
      throw new Error("Another transaction already used this nonce. Nothing was sent.");
    }
    throw e;
  }
}

/**
 * Zcash wallet errors that mean the payment certainly did not go out: the user declined, or
 * the wallet refused the request before signing. Anything else (a timeout, a provider error)
 * may have been sent, so the app keeps checking 1Click instead of offering to pay again.
 * WALLET_NOT_CONNECTED is not on the list: the WalletConnect adapter also raises it after the
 * wallet has answered, when the session changed during the request, so the ZEC may be gone.
 * The caller checks the connection before asking instead.
 */
const ZCASH_NOT_SENT = new Set([
  "USER_REJECTED",
  "WALLET_NOT_FOUND",
  "INVALID_INPUT",
  "UNSUPPORTED_METHOD",
  "UNSUPPORTED_CHAIN",
  // Another request is open in the wallet; this one never reached it.
  "REQUEST_PENDING",
]);
/** Provider errors the wallet raises before it builds a transaction. */
const ZCASH_REFUSED_BEFORE_SIGNING =
  /insufficient|not enough (funds|balance|zec)|wallet is locked|locked wallet|unlock (your|the) wallet/i;

function zcashCode(e: unknown): string | undefined {
  const code = (e as { code?: unknown } | null)?.code;
  return typeof code === "string" ? code : undefined;
}

export function zcashCertainlyNotSent(e: unknown): boolean {
  const code = zcashCode(e);
  if (code && ZCASH_NOT_SENT.has(code)) return true;
  if (code === "PROVIDER_ERROR" && ZCASH_REFUSED_BEFORE_SIGNING.test(errorMessage(e))) return true;
  return declined(e);
}

/** A Zcash wallet error as one plain sentence that says whether ZEC may have gone out. */
export function zcashErrorText(e: unknown): string {
  const code = zcashCode(e);
  const msg = errorMessage(e);
  if (code === "USER_REJECTED" || declined(e))
    return "You declined in NoirWallet. Nothing was sent.";
  if (code === "REQUEST_PENDING")
    return "NoirWallet has another request open. Finish or close it, then try again. Nothing was sent.";
  if (code === "UNSUPPORTED_CHAIN")
    return "NoirWallet is on the other Zcash network. Switch it, then try again. Nothing was sent.";
  if (code === "WALLET_NOT_FOUND")
    return "NoirWallet isn't installed or reachable. Nothing was sent.";
  if (/insufficient|not enough/i.test(msg))
    return "Not enough shielded ZEC in NoirWallet. Nothing was sent.";
  if (/locked/i.test(msg)) return "Unlock NoirWallet, then try again. Nothing was sent.";
  if (zcashCertainlyNotSent(e)) return "NoirWallet refused the payment. Nothing was sent.";
  return "NoirWallet didn't confirm the payment. Underpass checks 1Click for it until the quote ends before offering to pay again.";
}

/** Whether `address` has a transaction in the mempool that hasn't been mined yet. */
export async function hasPendingTx(
  address: Address,
  client: PublicClient = publicClient,
): Promise<boolean> {
  const [pending, latest] = await Promise.all([
    client.getTransactionCount({ address, blockTag: "pending" }),
    client.getTransactionCount({ address, blockTag: "latest" }),
  ]);
  return pending > latest;
}

/** Read errors in a row per transfer, for backing off; kept in memory only. */
const readFailures = new Map<string, number>();

/** 2 minutes, doubling with each read error in a row, up to 30 minutes. */
export function readRetryDelay(id: string): number {
  const n = (readFailures.get(id) ?? 0) + 1;
  readFailures.set(id, n);
  return Math.min(2 * MINUTE * 2 ** (n - 1), 30 * MINUTE);
}

/**
 * True for an error that says only that a node or service couldn't be reached in time: no
 * answer, a dropped connection, a rate limit. Every step is written to be run again after a
 * reload, so such a step is retried in place instead of failing the transfer.
 */
export function transientNetworkError(e: unknown): boolean {
  const transient = new Set([
    "HttpRequestError",
    "TimeoutError",
    "AbortError",
    "LimitExceededRpcError",
  ]);
  let cur: unknown = e;
  for (let depth = 0; depth < 6 && cur instanceof Error; depth++) {
    if (transient.has(cur.name)) return true;
    if (cur.name === "TypeError" && /fetch|network|load failed/i.test(cur.message)) return true;
    cur = cur.cause;
  }
  return false;
}

/** Runs a step; one that got through without a read error ends the run of errors. */
export async function withReadBackoff<T>(id: string, step: () => Promise<T>): Promise<T> {
  const before = readFailures.get(id);
  const r = await step();
  if (readFailures.get(id) === before) readFailures.delete(id);
  return r;
}

/** True when a wallet says the user declined, so nothing was sent. */
export function declined(e: unknown): boolean {
  const code = (e as { code?: unknown } | null)?.code;
  const causeCode = (e as { cause?: { code?: unknown } } | null)?.cause?.code;
  const name = (e as { name?: unknown } | null)?.name;
  return (
    code === 4001 ||
    code === "USER_REJECTED" ||
    causeCode === 4001 ||
    name === "UserRejectedRequestError" ||
    name === "WalletUserRejectedError" ||
    /user (rejected|denied|cancel)|rejected by (the )?user|request rejected/i.test(errorMessage(e))
  );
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

/** The nonce in signed bytes, or undefined when they can't be read as a transaction. */
export function rawNonce(raw: Hex): number | undefined {
  try {
    return parseTransaction(raw).nonce;
  } catch {
    return undefined;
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
