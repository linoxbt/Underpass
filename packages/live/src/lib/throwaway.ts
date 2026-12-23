import { ripemd160 } from "@noble/hashes/legacy.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { createBase58check } from "@scure/base";
import { privateKeyToAccount, generatePrivateKey } from "viem/accounts";
import { hexToBytes } from "viem";

/**
 * Throwaway addresses for dry quotes. 1Click validates address formats, so checks need
 * real-looking ones, but nobody should ever send funds to them: every key here is random
 * and discarded on the spot.
 */

const base58check = createBase58check(sha256);

/** Two-byte version prefixes for transparent P2PKH addresses (ZIP 32 / zcashd chainparams). */
const P2PKH_PREFIX = { mainnet: [0x1c, 0xb8], testnet: [0x1d, 0x25] } as const;

/** Encodes a 20-byte public key hash as a Zcash transparent address (t1... or tm...). */
export function zcashTransparentAddress(
  pubkeyHash: Uint8Array,
  network: "mainnet" | "testnet",
): string {
  if (pubkeyHash.length !== 20) throw new RangeError("pubkey hash must be 20 bytes");
  return base58check.encode(Uint8Array.from([...P2PKH_PREFIX[network], ...pubkeyHash]));
}

/** HASH160 = RIPEMD-160(SHA-256(x)), as in Bitcoin and Zcash transparent addresses. */
export function hash160(bytes: Uint8Array): Uint8Array {
  return ripemd160(sha256(bytes));
}

/** A transparent address for a fresh random key. The key is not kept. */
export function throwawayZcashAddress(network: "mainnet" | "testnet"): string {
  const account = privateKeyToAccount(generatePrivateKey());
  // viem gives the uncompressed key; compress it (02/03 + x) as Zcash wallets do.
  const uncompressed = hexToBytes(account.publicKey);
  const x = uncompressed.slice(1, 33);
  const yIsOdd = (uncompressed[64] ?? 0) % 2 === 1;
  const compressed = Uint8Array.from([yIsOdd ? 0x03 : 0x02, ...x]);
  return zcashTransparentAddress(hash160(compressed), network);
}

/** An EVM address for a fresh random key. The key is not kept. */
export function throwawayEvmAddress(): `0x${string}` {
  return privateKeyToAccount(generatePrivateKey()).address;
}

/** A NEAR implicit account id (64 hex chars) for a fresh random key. */
export function throwawayNearImplicitAccount(): string {
  return Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("hex");
}
