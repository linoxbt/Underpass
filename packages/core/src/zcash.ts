import type { Network } from "./network";
import { shieldedOnlyUnifiedAddress } from "./zcash-ua";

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

/**
 * The address a ZEC payout or refund is actually sent to. Sapling addresses go as they are;
 * a unified address loses its transparent receivers (see `shieldedOnlyUnifiedAddress`), so the
 * only way to pay it is shielded. Transparent addresses are refused: a payout there is public
 * and would tie the Zcash side to whoever owns that address.
 */
export function shieldedPayoutAddress(address: string, network: Network): string {
  const a = address.trim();
  switch (zcashAddressKind(a, network)) {
    case "sapling":
      return a;
    case "unified":
      return shieldedOnlyUnifiedAddress(a, network);
    case "transparent":
      throw new Error(
        "Underpass pays only shielded Zcash addresses. A transparent address would make the payout public.",
      );
    default:
      throw new Error("That is not a Zcash address for this network.");
  }
}
