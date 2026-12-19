import { sha256 } from "@noble/hashes/sha2.js";
import { bech32, createBase58check } from "@scure/base";
import { zatsToZecString } from "./amounts";
import type { Network } from "./network";
import {
  RECEIVER,
  decodeUnifiedAddress,
  encodeUnifiedAddress,
  shieldedOnlyUnifiedAddress,
} from "./zcash-ua";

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
  const a = normalizeZcashAddress(address);
  for (const kind of ["transparent", "sapling", "unified"] as const) {
    if (!PREFIXES[network][kind].test(a)) continue;
    return checksumOk(a, kind) ? kind : null;
  }
  return null;
}

/** Bech32 may be written all in capitals (as in QR codes); base58 is case-sensitive. */
export function normalizeZcashAddress(address: string): string {
  const a = address.trim();
  return /^(ZS|ZTESTSAPLING|U|UTEST)1[0-9A-Z]+$/.test(a) ? a.toLowerCase() : a;
}

/**
 * A typo in an address usually breaks its checksum. Transparent and Sapling checksums are
 * checked here; a unified address is checked when its receivers are decoded.
 */
function checksumOk(a: string, kind: ZcashAddressKind): boolean {
  try {
    if (kind === "transparent") return createBase58check(sha256).decode(a).length === 22;
    if (kind === "sapling") return bech32.decode(a as `${string}1${string}`, 90).words.length > 0;
    return true;
  } catch {
    return false;
  }
}

/**
 * The address a ZEC payout or refund is actually sent to. Sapling addresses go as they are;
 * a unified address loses its transparent receivers (see `shieldedOnlyUnifiedAddress`), so the
 * only way to pay it is shielded. Transparent addresses are refused: a payout there is public
 * and would tie the Zcash side to whoever owns that address.
 */
export function shieldedPayoutAddress(address: string, network: Network): string {
  const a = normalizeZcashAddress(address);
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
 * The address a 1Click refund is sent to. A unified address is cut down to its Orchard
 * receiver: 1Click fails to save a confidential quote whose refund is a full unified address
 * ("Error saving a quote to DB") and refuses Sapling-only ones, but takes Orchard-only. The
 * Orchard receiver is part of the user's own address, so the refund still reaches the same
 * wallet, shielded. Without an Orchard receiver this is `shieldedPayoutAddress`, which 1Click
 * may refuse; the caller then falls back to the transparent address with the user's consent.
 */
export function shieldedRefundAddress(address: string, network: Network): string {
  const payout = shieldedPayoutAddress(address, network);
  if (zcashAddressKind(payout, network) !== "unified") return payout;
  const orchard = decodeUnifiedAddress(payout, network).filter(
    (r) => r.typecode === RECEIVER.orchard,
  );
  return orchard.length ? encodeUnifiedAddress(orchard, network) : payout;
}

/**
 * A refund address that 1Click will take: one with an Orchard receiver. A Sapling address
 * or a Sapling-only unified address passes `shieldedRefundAddress` but 1Click refuses it
 * when the quote is made; a pasted refund address with no transparent fallback is checked
 * here first, so the user hears it before anything is quoted.
 */
export function orchardRefundAddress(address: string, network: Network): string {
  const refund = shieldedRefundAddress(address, network);
  const ok =
    zcashAddressKind(refund, network) === "unified" &&
    decodeUnifiedAddress(refund, network).some((r) => r.typecode === RECEIVER.orchard);
  if (!ok) {
    throw new Error(
      "Use a unified address (u1…) from a wallet with Orchard; 1Click can't refund to Sapling-only addresses.",
    );
  }
  return refund;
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

/**
 * A ZIP-321 payment request for one payment: `zcash:<address>?amount=<ZEC>`. Any ZIP-321
 * wallet (Zashi, YWallet, Zingo and others) opens it, or scans it as a QR code, with the
 * address and amount filled in.
 */
export function paymentUri(address: string, zats: bigint): string {
  if (zats <= 0n) throw new RangeError("A payment request needs a positive amount.");
  if (!/^[a-zA-Z0-9]+$/.test(address)) throw new Error("Not a Zcash address.");
  return `zcash:${address}?amount=${zatsToZecString(zats)}`;
}
