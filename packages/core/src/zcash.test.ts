import { describe, expect, it } from "vitest";
import vectors from "./fixtures/zip316-unified-address.json";
import {
  orchardRefundAddress,
  paymentUri,
  shieldedPayoutAddress,
  shieldedRefundAddress,
  zcashAddressKind,
} from "./zcash";
import { decodeUnifiedAddress, RECEIVER, unifiedReceiverKinds } from "./zcash-ua";

const UA =
  "u17ffs7tw0zn5d3qqfy8zmg8wkdc7x2m4n6lp8wzf8a0kj0sx3d5yv6c3ghwqr0y5q4n2x9h7ej6cd4xg5h0v3zs6k8f2ul9lmy8zcz7pq9t4e3w2a6s5d4f3g2h7j8k9l0q2w3e4r5t6y7u8i9o0p2a3s4d5f6g7h8j9k0l2u0yjh0f";

/** Real encodings with valid checksums (made for the tests; nobody holds their keys). */
const T1 = "t1HsshgxHJpLirCr5mL6drLVKXZimwvJBn7";
const ZS = "zs1qqrsu9guyv4rzwplgex4gkmzd9c8wl593jfe4gdg47mtm3xt6tv7pelw7h7qxzs3rq0jvstrr35";

describe("zcash addresses", () => {
  it("classifies mainnet transparent, sapling and unified addresses", () => {
    expect(zcashAddressKind(T1, "mainnet")).toBe("transparent");
    expect(zcashAddressKind(ZS, "mainnet")).toBe("sapling");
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

describe("address checksums", () => {
  it("refuses a Sapling or transparent address with one character changed", () => {
    const zsTypo = ZS.slice(0, 20) + (ZS[20] === "q" ? "p" : "q") + ZS.slice(21);
    expect(zcashAddressKind(zsTypo, "mainnet")).toBeNull();
    const tTypo = T1.slice(0, 10) + (T1[10] === "a" ? "b" : "a") + T1.slice(11);
    expect(zcashAddressKind(tTypo, "mainnet")).toBeNull();
  });

  it("accepts a Sapling address written in capitals", () => {
    expect(shieldedPayoutAddress(ZS.toUpperCase(), "mainnet")).toBe(ZS);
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
    const zs = ZS;
    expect(shieldedPayoutAddress(` ${zs} `, "mainnet")).toBe(zs);
    expect(() => shieldedPayoutAddress(T1, "mainnet")).toThrow(/only shielded/);
    expect(() => shieldedPayoutAddress("0xabc", "mainnet")).toThrow(/not a Zcash address/);
  });
});

describe("shieldedRefundAddress", () => {
  const withOrchard =
    vectors.vectors.find((v) => v.p2pkh_bytes && v.sapling_raw_addr && v.orchard_raw_addr)
      ?.unified_addr ?? "";
  const saplingOnly =
    vectors.vectors.find((v) => v.sapling_raw_addr && !v.orchard_raw_addr && !v.p2pkh_bytes)
      ?.unified_addr ?? "";

  it("keeps only the Orchard receiver of a unified address", () => {
    expect(withOrchard).not.toBe("");
    const out = shieldedRefundAddress(withOrchard, "mainnet");
    const r = decodeUnifiedAddress(out, "mainnet");
    expect(r.map((x) => x.typecode)).toEqual([RECEIVER.orchard]);
    const orchard = decodeUnifiedAddress(withOrchard, "mainnet").find(
      (x) => x.typecode === RECEIVER.orchard,
    );
    expect(r[0]?.data).toEqual(orchard?.data);
    // Short enough for 1Click to save as a confidential refund.
    expect(out.length).toBeLessThan(120);
  });

  it("leaves addresses without an Orchard receiver as payouts would send them", () => {
    if (saplingOnly) {
      expect(shieldedRefundAddress(saplingOnly, "mainnet")).toBe(
        shieldedPayoutAddress(saplingOnly, "mainnet"),
      );
    }
    expect(() => shieldedRefundAddress(T1, "mainnet")).toThrow(/only shielded/);
  });
});

describe("orchardRefundAddress", () => {
  const withOrchard =
    vectors.vectors.find((v) => v.p2pkh_bytes && v.sapling_raw_addr && v.orchard_raw_addr)
      ?.unified_addr ?? "";
  const saplingOnly =
    vectors.vectors.find((v) => v.sapling_raw_addr && !v.orchard_raw_addr && !v.p2pkh_bytes)
      ?.unified_addr ?? "";

  it("takes a unified address with an Orchard receiver", () => {
    expect(orchardRefundAddress(withOrchard, "mainnet")).toBe(
      shieldedRefundAddress(withOrchard, "mainnet"),
    );
  });

  it("refuses Sapling addresses that 1Click won't refund to", () => {
    expect(() => orchardRefundAddress(ZS, "mainnet")).toThrow(/Orchard/);
    if (saplingOnly) expect(() => orchardRefundAddress(saplingOnly, "mainnet")).toThrow(/Orchard/);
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

describe("paymentUri", () => {
  it("builds a ZIP-321 request with the amount in ZEC", () => {
    expect(paymentUri("t1DepositAddress", 1_428_000n)).toBe(
      "zcash:t1DepositAddress?amount=0.01428",
    );
    expect(paymentUri("t1Dep", 100_000_000n)).toBe("zcash:t1Dep?amount=1");
  });
  it("refuses a zero amount or a malformed address", () => {
    expect(() => paymentUri("t1Dep", 0n)).toThrow();
    expect(() => paymentUri("t1Dep?amount=9", 1n)).toThrow();
  });
});
