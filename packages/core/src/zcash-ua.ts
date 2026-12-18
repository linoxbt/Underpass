import { blake2b } from "@noble/hashes/blake2";
import { bech32m } from "@scure/base";
import type { Network } from "./network";

/**
 * Unified Addresses (ZIP 316). A UA bundles receivers of several kinds; a sender may pay any
 * one of them. NoirWallet's UA can carry a transparent receiver next to its shielded ones, and
 * nothing stops 1Click from paying that one, which would put the payout on the public chain.
 * So bridge out pays a copy of the user's UA with its transparent receivers removed: the same
 * wallet owns the shielded receivers, so it still sees the payment, and the only way left to
 * pay it is shielded.
 */

export const RECEIVER = { p2pkh: 0x00, p2sh: 0x01, sapling: 0x02, orchard: 0x03 } as const;

export type Receiver = { typecode: number; data: Uint8Array };

const HRP: Record<Network, string> = { mainnet: "u", testnet: "utest" };

const EXPECTED_LEN: Record<number, number> = {
  [RECEIVER.p2pkh]: 20,
  [RECEIVER.p2sh]: 20,
  [RECEIVER.sapling]: 43,
  [RECEIVER.orchard]: 43,
};

const enc = new TextEncoder();

function personal(tag: string, ...rest: number[]): Uint8Array {
  const p = new Uint8Array(16);
  p.set(enc.encode(tag));
  p.set(rest, tag.length);
  return p;
}

const L_H = 64;

function hRound(i: number, u: Uint8Array, len: number): Uint8Array {
  return blake2b(u, { dkLen: len, personalization: personal("UA_F4Jumble_H", i, 0, 0) });
}

function gRound(i: number, u: Uint8Array, len: number): Uint8Array {
  const out = new Uint8Array(len);
  for (let j = 0; j * 64 < len; j++) {
    const block = blake2b(u, {
      dkLen: 64,
      personalization: personal("UA_F4Jumble_G", i, j & 0xff, j >> 8),
    });
    out.set(block.subarray(0, Math.min(64, len - j * 64)), j * 64);
  }
  return out;
}

function xor(a: Uint8Array, b: Uint8Array): Uint8Array {
  return a.map((x, i) => x ^ (b[i] ?? 0));
}

function split(m: Uint8Array) {
  if (m.length < 48 || m.length > 4_194_368) throw new Error("bad F4Jumble length");
  const lL = Math.min(L_H, Math.floor(m.length / 2));
  return [m.subarray(0, lL), m.subarray(lL)] as const;
}

export function f4jumble(m: Uint8Array): Uint8Array {
  const [a, b] = split(m);
  const x = xor(b, gRound(0, a, b.length));
  const y = xor(a, hRound(0, x, a.length));
  const d = xor(x, gRound(1, y, x.length));
  const c = xor(y, hRound(1, d, y.length));
  return Uint8Array.from([...c, ...d]);
}

export function f4jumbleInv(m: Uint8Array): Uint8Array {
  const [c, d] = split(m);
  const y = xor(c, hRound(1, d, c.length));
  const x = xor(d, gRound(1, y, d.length));
  const a = xor(y, hRound(0, x, y.length));
  const b = xor(x, gRound(0, a, x.length));
  return Uint8Array.from([...a, ...b]);
}

function readCompactSize(buf: Uint8Array, at: number): [number, number] {
  const first = buf[at];
  if (first === undefined) throw new Error("truncated");
  if (first < 0xfd) return [first, at + 1];
  if (first === 0xfd) {
    const v = (buf[at + 1] ?? 0) | ((buf[at + 2] ?? 0) << 8);
    if (v < 0xfd) throw new Error("non-canonical compact size");
    return [v, at + 3];
  }
  throw new Error("compact size too large");
}

function writeCompactSize(n: number): number[] {
  return n < 0xfd ? [n] : [0xfd, n & 0xff, n >> 8];
}

function padding(hrp: string): Uint8Array {
  const p = new Uint8Array(16);
  p.set(enc.encode(hrp));
  return p;
}

/** Decodes a unified address into its receivers, checking the ZIP 316 rules that matter here. */
export function decodeUnifiedAddress(address: string, network: Network): Receiver[] {
  const { prefix, words } = bech32m.decode(address.trim() as `${string}1${string}`, false);
  if (prefix !== HRP[network]) throw new Error("Not a unified address for this network.");
  const raw = f4jumbleInv(bech32m.fromWords(words));
  const pad = raw.subarray(raw.length - 16);
  if (!pad.every((v, i) => v === padding(prefix)[i]))
    throw new Error("Bad unified address padding.");
  const body = raw.subarray(0, raw.length - 16);
  const receivers: Receiver[] = [];
  let at = 0;
  while (at < body.length) {
    const [typecode, a1] = readCompactSize(body, at);
    const [len, a2] = readCompactSize(body, a1);
    if (a2 + len > body.length) throw new Error("Truncated unified address.");
    const want = EXPECTED_LEN[typecode];
    if (want !== undefined && want !== len) throw new Error("Bad receiver length.");
    const last = receivers.at(-1);
    if (last && last.typecode >= typecode) throw new Error("Receivers out of order.");
    receivers.push({ typecode, data: body.slice(a2, a2 + len) });
    at = a2 + len;
  }
  if (receivers.length === 0) throw new Error("Empty unified address.");
  return receivers;
}

export function encodeUnifiedAddress(receivers: readonly Receiver[], network: Network): string {
  const sorted = [...receivers].sort((a, b) => a.typecode - b.typecode);
  const body = sorted.flatMap((r) => [
    ...writeCompactSize(r.typecode),
    ...writeCompactSize(r.data.length),
    ...r.data,
  ]);
  const raw = Uint8Array.from([...body, ...padding(HRP[network])]);
  return bech32m.encode(HRP[network], bech32m.toWords(f4jumble(raw)), false);
}

const TRANSPARENT = new Set<number>([RECEIVER.p2pkh, RECEIVER.p2sh]);
const SHIELDED = new Set<number>([RECEIVER.sapling, RECEIVER.orchard]);

/**
 * The same UA with its transparent receivers removed. Throws if it has no Sapling or Orchard
 * receiver, since a payout to it could then only be public. Receivers of unknown types are
 * dropped too: a sender can't be relied on to pay them.
 */
export function shieldedOnlyUnifiedAddress(address: string, network: Network): string {
  const receivers = decodeUnifiedAddress(address, network);
  const kept = receivers.filter((r) => SHIELDED.has(r.typecode));
  if (kept.length === 0) {
    throw new Error(
      "This unified address has no shielded receiver, so a payout to it would be public.",
    );
  }
  if (kept.length === receivers.length) return address.trim();
  return encodeUnifiedAddress(kept, network);
}

/** Which receiver kinds a UA carries, for the UI. */
export function unifiedReceiverKinds(address: string, network: Network) {
  const r = decodeUnifiedAddress(address, network).map((x) => x.typecode);
  return {
    orchard: r.includes(RECEIVER.orchard),
    sapling: r.includes(RECEIVER.sapling),
    transparent: r.some((t) => TRANSPARENT.has(t)),
  };
}
