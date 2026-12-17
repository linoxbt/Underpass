import { bsc } from "viem/chains";

/** BNB Smart Chain mainnet. Privacy Pools v2 is deployed here, and the hackathon is mainnet-only. */
export const BSC = bsc;
export const BSC_CHAIN_ID = 56 as const;

/** Name the 0xbow relayer uses for BNB Chain in `GET /v1/details`. */
export const RELAYER_CHAIN_KEY = "bsc" as const;

/** Zcash mainnet. ZEC uses 8 decimals (1 ZEC = 100,000,000 zatoshi). */
export const ZCASH = {
  network: "mainnet",
  decimals: 8,
  /** Transparent P2PKH addresses on mainnet start with "t1". */
  transparentPrefix: "t1",
} as const;
