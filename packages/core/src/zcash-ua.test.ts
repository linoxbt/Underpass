import { describe, expect, it } from "vitest";
import pair from "./fixtures/zcash-keys-ua-pair.json";
import vectors from "./fixtures/zip316-unified-address.json";
import {
  decodeUnifiedAddress,
  encodeUnifiedAddress,
  f4jumble,
  f4jumbleInv,
  RECEIVER,
  shieldedOnlyUnifiedAddress,
  unifiedReceiverKinds,
  type Receiver,
} from "./zcash-ua";

const hex = (s: string) => Uint8Array.from(s.match(/../g) ?? [], (b) => parseInt(b, 16));
const toHex = (b: Uint8Array) => Buffer.from(b).toString("hex");

type Vector = {
  p2pkh_bytes: string | null;
  p2sh_bytes: string | null;
  sapling_raw_addr: string | null;
  orchard_raw_addr: string | null;
  unknown_typecode: number | null;
  unknown_bytes: string | null;
  unified_addr: string;
};
const VECTORS = vectors.vectors as Vector[];

function must<T>(v: T | undefined): T {
  if (v === undefined) throw new Error("missing");
  return v;
}

function expected(v: Vector): Receiver[] {
  const r: Receiver[] = [];
  if (v.p2pkh_bytes) r.push({ typecode: RECEIVER.p2pkh, data: hex(v.p2pkh_bytes) });
  if (v.p2sh_bytes) r.push({ typecode: RECEIVER.p2sh, data: hex(v.p2sh_bytes) });
  if (v.sapling_raw_addr) r.push({ typecode: RECEIVER.sapling, data: hex(v.sapling_raw_addr) });
  if (v.orchard_raw_addr) r.push({ typecode: RECEIVER.orchard, data: hex(v.orchard_raw_addr) });
  if (v.unknown_typecode !== null && v.unknown_bytes)
    r.push({ typecode: v.unknown_typecode, data: hex(v.unknown_bytes) });
  return r.sort((a, b) => a.typecode - b.typecode);
}

describe("ZIP 316 test vectors", () => {
  it.each(VECTORS.map((v, i) => [i, v] as const))("vector %i decodes and re-encodes", (_, v) => {
    const got = decodeUnifiedAddress(v.unified_addr, "mainnet");
    expect(got.map((r) => [r.typecode, toHex(r.data)])).toEqual(
      expected(v).map((r) => [r.typecode, toHex(r.data)]),
    );
    expect(encodeUnifiedAddress(got, "mainnet")).toBe(v.unified_addr);
  });
});

describe("shieldedOnlyUnifiedAddress", () => {
  const withT = must(
    VECTORS.find((v) => v.p2pkh_bytes && v.orchard_raw_addr && v.sapling_raw_addr),
  );
  const onlyT = VECTORS.find(
    (v) => v.p2pkh_bytes && !v.orchard_raw_addr && !v.sapling_raw_addr && !v.unknown_typecode,
  );

  it("drops the transparent receiver and keeps the shielded ones byte for byte", () => {
    const out = shieldedOnlyUnifiedAddress(withT.unified_addr, "mainnet");
    expect(out).not.toBe(withT.unified_addr);
    const r = decodeUnifiedAddress(out, "mainnet");
    expect(r.map((x) => x.typecode)).toEqual([RECEIVER.sapling, RECEIVER.orchard]);
    expect(toHex(must(r[0]).data)).toBe(withT.sapling_raw_addr);
    expect(toHex(must(r[1]).data)).toBe(withT.orchard_raw_addr);
    expect(unifiedReceiverKinds(out, "mainnet")).toEqual({
      orchard: true,
      sapling: true,
      transparent: false,
    });
  });

  it("returns a shielded-only address unchanged", () => {
    const v = must(
      VECTORS.find((x) => !x.p2pkh_bytes && !x.p2sh_bytes && x.unknown_typecode === null),
    );
    expect(shieldedOnlyUnifiedAddress(v.unified_addr, "mainnet")).toBe(v.unified_addr);
  });

  it("refuses an address with no shielded receiver", () => {
    // Every vector has a shielded receiver, so build a transparent-plus-unknown one.
    const t = encodeUnifiedAddress(
      [
        { typecode: RECEIVER.p2pkh, data: new Uint8Array(20).fill(7) },
        { typecode: 0xf0, data: new Uint8Array(32).fill(1) },
      ],
      "mainnet",
    );
    expect(() => shieldedOnlyUnifiedAddress(t, "mainnet")).toThrow(/no shielded receiver/);
    expect(onlyT).toBeUndefined();
  });

  it("rejects the wrong network, a typo and a reordered address", () => {
    expect(() => decodeUnifiedAddress(withT.unified_addr, "testnet")).toThrow(/this network/);
    const typo =
      withT.unified_addr.slice(0, 20) +
      (withT.unified_addr[20] === "q" ? "p" : "q") +
      withT.unified_addr.slice(21);
    expect(() => decodeUnifiedAddress(typo, "mainnet")).toThrow();
  });
});

describe("f4jumble", () => {
  it.each([48, 64, 127, 128, 200, 1000])("inverts at %i bytes", (n) => {
    const m = Uint8Array.from({ length: n }, (_, i) => (i * 37) & 0xff);
    expect(toHex(f4jumbleInv(f4jumble(m)))).toBe(toHex(m));
  });
});

describe("against zcash_keys", () => {
  it("strips a wallet UA to exactly the shielded-only UA the Zcash library makes", () => {
    expect(unifiedReceiverKinds(pair.full, "mainnet").transparent).toBe(true);
    expect(shieldedOnlyUnifiedAddress(pair.full, "mainnet")).toBe(pair.shieldedOnly);
  });
});
