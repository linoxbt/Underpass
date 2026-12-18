import { fallback, http, type Transport } from "viem";
import { env } from "./env";
import { network } from "./network";

const mainnet = network.bsc.id === 56;

/**
 * JSON-RPC endpoint for one-time addresses, broadcasts and the Privacy Pools SDK. Note
 * discovery reads history from the ASP, so any RPC works; publicnode answered reliably in
 * the Phase 1 probes where viem's default did not.
 */
export const bscRpcUrl =
  env.NEXT_PUBLIC_BSC_RPC_URL ??
  (mainnet ? "https://bsc-rpc.publicnode.com" : "https://bsc-testnet-rpc.publicnode.com");

/**
 * JSON-RPC endpoint for reads about the user's own wallet (its balance, whether it is a
 * contract). A different provider from `bscRpcUrl`, so neither sees both the wallet and its
 * one-time addresses. Transactions the wallet signs go through the wallet's own RPC.
 */
export const walletRpcUrl =
  env.NEXT_PUBLIC_BSC_WALLET_RPC_URL ??
  (mainnet
    ? "https://bsc-dataseed.bnbchain.org"
    : "https://data-seed-prebsc-1-s1.bnbchain.org:8545");

/**
 * RPC for the user's own Privacy Pools account. The SDK reads it as the owner (contract calls
 * "from" the wallet, receipts of its deposits) and syncs the pool's Merkle trees with event
 * queries in 10,000-block windows. bnbchain's public dataseed refuses event queries, so the
 * account uses a wallet RPC only when one is configured, and the read RPC otherwise.
 */
export const poolAccountRpcUrl = env.NEXT_PUBLIC_BSC_WALLET_RPC_URL ?? bscRpcUrl;

/**
 * Public RPCs refuse requests now and then: rate limits, and BNB's dataseed answers 403 to
 * some requests at random. A single refused contract read fails a whole step (the keystore
 * check, a deposit), so every request is retried with backoff (about 12 s in all), and then
 * tried on the next endpoint in the list.
 */
const RETRY = { retryCount: 5, retryDelay: 400 } as const;

function transportFor(urls: readonly string[]): Transport {
  const list = [...new Set(urls)].map((u) => http(u, RETRY));
  const [only] = list;
  return list.length === 1 && only ? only : fallback(list, { rank: false });
}

/** One-time addresses and public reads: only the read RPC, so they never reach the wallet's. */
export const readTransport = transportFor([bscRpcUrl]);

/** The user's wallet: its own RPC first, the read RPC if that one refuses. */
export const walletTransport = transportFor([walletRpcUrl, bscRpcUrl]);

/** The user's own pool account: see `poolAccountRpcUrl`; the wallet RPC as a fallback for reads. */
export const poolAccountTransport = transportFor([poolAccountRpcUrl, walletRpcUrl]);
