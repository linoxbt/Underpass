import { describe, expect, it } from "vitest";
import { isShieldedZcashAddress, zcashAddressKind } from "./zcash";

const UA =
  "u17ffs7tw0zn5d3qqfy8zmg8wkdc7x2m4n6lp8wzf8a0kj0sx3d5yv6c3ghwqr0y5q4n2x9h7ej6cd4xg5h0v3zs6k8f2ul9lmy8zcz7pq9t4e3w2a6s5d4f3g2h7j8k9l0q2w3e4r5t6y7u8i9o0p2a3s4d5f6g7h8j9k0l2u0yjh0f";

describe("zcash addresses", () => {
  it("classifies mainnet transparent, sapling and unified addresses", () => {
    expect(zcashAddressKind("t1Rv4exT7bqhZqi2j7xz8bUHDMxwosrjADU", "mainnet")).toBe("transparent");
    expect(zcashAddressKind(`zs1${"q".repeat(75)}`, "mainnet")).toBe("sapling");
    expect(zcashAddressKind(UA.replace(/[bio1]/g, "q").replace(/^uq/, "u1"), "mainnet")).toBe(
      "unified",
    );
  });

  it("rejects wrong-network and malformed addresses", () => {
    expect(zcashAddressKind("tmEZhbWHTpdKMw5it8YDspUXSMGQyFwovpU", "mainnet")).toBeNull();
    expect(zcashAddressKind("tmEZhbWHTpdKMw5it8YDspUXSMGQyFwovpU", "testnet")).toBe("transparent");
    expect(zcashAddressKind("0x1234", "mainnet")).toBeNull();
  });

  it("treats sapling and unified as shielded", () => {
    expect(isShieldedZcashAddress(`zs1${"q".repeat(75)}`, "mainnet")).toBe(true);
    expect(isShieldedZcashAddress("t1Rv4exT7bqhZqi2j7xz8bUHDMxwosrjADU", "mainnet")).toBe(false);
  });
});
