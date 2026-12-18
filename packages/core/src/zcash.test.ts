import { describe, expect, it } from "vitest";
import vectors from "./fixtures/zip316-unified-address.json";
import { shieldedPayoutAddress, zcashAddressKind } from "./zcash";
import { unifiedReceiverKinds } from "./zcash-ua";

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
});

describe("shieldedPayoutAddress", () => {
  const ua = vectors.vectors.find((v) => v.p2pkh_bytes && v.orchard_raw_addr)?.unified_addr ?? "";

  it("strips a unified address's transparent receiver", () => {
    const out = shieldedPayoutAddress(ua, "mainnet");
    expect(out).not.toBe(ua);
    expect(unifiedReceiverKinds(out, "mainnet").transparent).toBe(false);
  });

  it("passes a Sapling address through and refuses transparent or foreign ones", () => {
    const zs = `zs1${"q".repeat(75)}`;
    expect(shieldedPayoutAddress(` ${zs} `, "mainnet")).toBe(zs);
    expect(() => shieldedPayoutAddress(`t1${"a".repeat(33)}`, "mainnet")).toThrow(/only shielded/);
    expect(() => shieldedPayoutAddress("0xabc", "mainnet")).toThrow(/not a Zcash address/);
  });
});

describe("throwawayTransparentAddress", () => {
  it("makes a fresh, well-formed address for each network", async () => {
    const { throwawayTransparentAddress, zcashAddressKind } = await import("./zcash");
    const a = throwawayTransparentAddress("mainnet");
    const b = throwawayTransparentAddress("mainnet");
    expect(a).not.toBe(b);
    expect(zcashAddressKind(a, "mainnet")).toBe("transparent");
    expect(zcashAddressKind(throwawayTransparentAddress("testnet"), "testnet")).toBe("transparent");
  });
});
