import { env } from "./env";
import { network } from "./network";

/**
 * JSON-RPC endpoint for BSC reads and broadcasts. Note discovery reads history from the
 * ASP, so any RPC works; publicnode is the fallback because it answered reliably in the
 * Phase 1 probes where viem's default did not.
 */
export const bscRpcUrl =
  env.NEXT_PUBLIC_BSC_RPC_URL ??
  (network.bsc.id === 56
    ? "https://bsc-rpc.publicnode.com"
    : "https://bsc-testnet-rpc.publicnode.com");
