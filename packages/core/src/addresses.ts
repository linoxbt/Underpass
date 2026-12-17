import type { Address } from "viem";

/**
 * Privacy Pools v2 contracts on BNB Chain (chain 56), from the 0xbow deployment list.
 * Every address is checksummed; `addresses.test.ts` fails if one is not.
 */
export const PRIVACY_POOLS = {
  entrypoint: "0xca1e072236D231130059eeA6Bfceb7F4e9a1F0C3",
  poolVault: "0x0Eb42804BF897662aF851370eaeAdcDBEC1b97ed",
  keystore: "0x6E463391c79b7e1A88eF26E0B023f9A6C9938a71",
  privacyPoolRelay: "0x01a8Fa4dbb60187aD8d3c3d08E7Fb8C14198A461",
  relaySwaps: "0xd0395c08DD8eA7671a7A65bDca8E473e8E8260a8",
  ppRouter: "0x9929Ad2Edc2E0B5D59C3f5b2910812D0c8b84E16",
  aspRegistry: "0x259C0BEa1d783c202509BD3b2688d23b8AEf58B0",
  accessRouter: "0x40a6bC296D87f71Ab31Ca3Bfb50513441fBD5160",
} as const satisfies Record<string, Address>;

/** Tokens Underpass may route through a pool. */
export const TOKENS = {
  /** Placeholder the Entrypoint uses for native BNB. */
  nativeBnb: "0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE",
  ppUsdt: "0x6C17bE9c864254CA4b2d36223f31AdE94B4d64c2",
} as const satisfies Record<string, Address>;
