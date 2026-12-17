import type { Network } from "./network";

export type ZcashAddressKind = "transparent" | "sapling" | "unified";

const PREFIXES: Record<Network, Record<ZcashAddressKind, RegExp>> = {
  mainnet: {
    transparent: /^t[13][1-9A-HJ-NP-Za-km-z]{33}$/,
    sapling: /^zs1[02-9ac-hj-np-z]{75}$/,
    unified: /^u1[02-9ac-hj-np-z]{100,}$/,
  },
  testnet: {
    transparent: /^t[m2][1-9A-HJ-NP-Za-km-z]{33}$/,
    sapling: /^ztestsapling1[02-9ac-hj-np-z]{75}$/,
    unified: /^utest1[02-9ac-hj-np-z]{100,}$/,
  },
};

/**
 * Classifies a Zcash address by its encoding shape. This catches typos and wrong-network
 * addresses before a quote; 1Click and the wallet still validate checksums.
 */
export function zcashAddressKind(address: string, network: Network): ZcashAddressKind | null {
  const a = address.trim();
  for (const kind of ["transparent", "sapling", "unified"] as const) {
    if (PREFIXES[network][kind].test(a)) return kind;
  }
  return null;
}

export function isShieldedZcashAddress(address: string, network: Network): boolean {
  const kind = zcashAddressKind(address, network);
  return kind === "sapling" || kind === "unified";
}
