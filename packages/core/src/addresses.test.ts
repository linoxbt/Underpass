import { describe, expect, it } from "vitest";
import { isAddress } from "viem";
import { PRIVACY_POOLS, TOKENS } from "./addresses";

describe("contract addresses", () => {
  const all = { ...PRIVACY_POOLS, ...TOKENS };

  it.each(Object.entries(all))("%s is a checksummed address", (_name, address) => {
    expect(isAddress(address, { strict: true })).toBe(true);
  });

  it("has no duplicate addresses", () => {
    const lower = Object.values(all).map((a) => a.toLowerCase());
    expect(new Set(lower).size).toBe(lower.length);
  });
});
