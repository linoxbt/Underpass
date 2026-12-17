import { describe, expect, it } from "vitest";
import { hexToBytes } from "viem";
import {
  hash160,
  throwawayEvmAddress,
  throwawayNearImplicitAccount,
  throwawayZcashAddress,
  zcashTransparentAddress,
} from "./throwaway";

// Compressed public key of private key 1 (the secp256k1 generator). Its HASH160 is a
// well-known value (Bitcoin address 1BgGZ9tcN4rm9KBzDn7KprQz87SZ26SAMH).
const GENERATOR_PUBKEY = "0x0279be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798";
const GENERATOR_HASH160 = "751e76e8199196d454941c45d1b3a323f1433bd6";

describe("Zcash transparent addresses", () => {
  it("computes HASH160 of a known key", () => {
    expect(Buffer.from(hash160(hexToBytes(GENERATOR_PUBKEY))).toString("hex")).toBe(
      GENERATOR_HASH160,
    );
  });

  it("uses t1 on mainnet and tm on testnet", () => {
    const hash = hexToBytes(`0x${GENERATOR_HASH160}`);
    expect(zcashTransparentAddress(hash, "mainnet")).toMatch(/^t1[1-9A-HJ-NP-Za-km-z]{33}$/);
    expect(zcashTransparentAddress(hash, "testnet")).toMatch(/^tm[1-9A-HJ-NP-Za-km-z]{33}$/);
  });

  it("rejects a hash of the wrong length", () => {
    expect(() => zcashTransparentAddress(new Uint8Array(19), "mainnet")).toThrow(RangeError);
  });

  it("makes a different address each time", () => {
    expect(throwawayZcashAddress("mainnet")).not.toBe(throwawayZcashAddress("mainnet"));
  });
});

describe("other throwaway addresses", () => {
  it("makes checksummed EVM addresses", () => {
    expect(throwawayEvmAddress()).toMatch(/^0x[0-9a-fA-F]{40}$/);
  });

  it("makes 64-hex NEAR implicit accounts", () => {
    expect(throwawayNearImplicitAccount()).toMatch(/^[0-9a-f]{64}$/);
  });
});
