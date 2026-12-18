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
