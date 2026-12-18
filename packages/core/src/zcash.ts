import { sha256 } from "@noble/hashes/sha2.js";
import { createBase58check } from "@scure/base";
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

/**
 * A transparent address for random bytes, for dry (price-only) quotes. Nothing can spend
 * from it and nothing is ever sent there: it stands in for the user's own address, so an
 * estimate tells 1Click nothing about who is asking.
 */
export function throwawayTransparentAddress(network: Network): string {
  const prefix = network === "mainnet" ? [0x1c, 0xb8] : [0x1d, 0x25];
  const hash = crypto.getRandomValues(new Uint8Array(20));
  return createBase58check(sha256).encode(Uint8Array.from([...prefix, ...hash]));
}
