import { base58 } from "@scure/base";
import { hexToBytes, type Address, type Hex } from "viem";
import { ONE_CLICK_ASSETS, ZEC_PAYOUT_FEE_ZAT } from "./oneclick";
import type { PayoutPart } from "./machine";

/**
 * The private-shard hold. Bridge out can stop the swap inside a Confidential
 * Intents account instead of paying Zcash at once, then pay out hours later. The public
 * BSC deposit and the Zcash payout are then far apart in time, which is the pairing NEAR's
 * docs warn about for direct swaps.
 *
 * The account is the one-time BSC key's own EVM address: Confidential Intents accepts an
 * EVM address as an account id and verifies ERC-191 signatures from its key, so the
 * browser that already holds that key can spend from the account without a NEAR wallet.
 */

/** How long funds wait in the private account. Each transfer draws a time in this window. */
export const HOLD_DEFAULTS = { minHoldMs: 2 * 3_600_000, maxHoldMs: 12 * 3_600_000 } as const;

/** NEAR Intents' verifier for the private shard; a public intent names `intents.near`. */
export const CONFIDENTIAL_VERIFIER = "intents.far";

/** A Confidential Intents account id for an EVM key: the address in lowercase hex. */
export function confidentialAccountId(address: Address): string {
  return address.toLowerCase();
}

/**
 * When the payout may start: a uniform draw in the hold window. `random01` is in [0, 1);
 * pass a cryptographic source in the app so the delay can't be predicted from the deposit.
 */
export function pickPayoutAt(
  now: number,
  random01: number,
  window: { minHoldMs: number; maxHoldMs: number } = HOLD_DEFAULTS,
): number {
  if (!(random01 >= 0 && random01 < 1)) throw new RangeError("random01 must be in [0, 1)");
  if (window.maxHoldMs < window.minHoldMs) throw new RangeError("hold window is inverted");
  return now + window.minHoldMs + Math.floor(random01 * (window.maxHoldMs - window.minHoldMs));
}

/*
 * Split release. A hold that pays out in one go still sends the user the whole amount at once,
 * so the public payout (1Click's Zcash withdrawal) can be matched to the deposit by its size.
 * A large enough hold is paid in two or three parts of random size, each at its own random
 * time in the hold window. No public payout then equals the deposit, and none lines up with
 * it in time. Each part pays 1Click's flat fee once more, so parts are only used when that
 * fee stays under about 2% of the part.
 */

/** The smallest part worth paying separately: 50 flat payout fees, so a fee is ≤ 2% of it. */
export const SPLIT_MIN_PART_ZAT = 50n * ZEC_PAYOUT_FEE_ZAT;

/** At most this many parts. */
export const MAX_PAYOUT_PARTS = 3;

/** Parts are at least this far apart, so two payouts never go out back to back. */
export const PART_GAP_MS = 20 * 60_000;

/**
 * The smallest share, in basis points, a plan of `parts` parts can give one part: weights are
 * drawn in [0.5, 1.5), so a part gets at least 0.5 / (0.5 + 1.5 × (parts − 1)).
 */
function minShareBps(parts: number): bigint {
  return BigInt(Math.floor((0.5 / (0.5 + 1.5 * (parts - 1))) * 10_000));
}

/** How many parts a hold of `amountZat` can be split into while every part stays above the minimum. */
export function maxPayoutParts(amountZat: bigint): number {
  for (let k = MAX_PAYOUT_PARTS; k >= 2; k--) {
    if ((amountZat * minShareBps(k)) / 10_000n >= SPLIT_MIN_PART_ZAT) return k;
  }
  return 1;
}

/**
 * Plans the release of a hold: one part for a small hold, otherwise two or three parts with
 * random shares, each at an independent random time in the hold window, in time order and at
 * least {@link PART_GAP_MS} apart. `rand` must give values in [0, 1); pass a cryptographic
 * source in the app. Shares are basis points that sum to 10,000.
 */
export function planPayoutParts(
  now: number,
  amountZat: bigint,
  rand: () => number,
  window: { minHoldMs: number; maxHoldMs: number } = HOLD_DEFAULTS,
): PayoutPart[] {
  const most = maxPayoutParts(amountZat);
  const count = most < 2 ? 1 : 2 + Math.floor(rand() * (most - 1));
  const times = Array.from({ length: count }, () => pickPayoutAt(now, rand(), window)).sort(
    (a, b) => a - b,
  );
  for (let i = 1; i < times.length; i++) {
    times[i] = Math.max(times[i] ?? 0, (times[i - 1] ?? 0) + PART_GAP_MS);
  }
  if (count === 1) return [{ at: times[0] ?? now, shareBps: 10_000 }];
  const weights = Array.from({ length: count }, () => 0.5 + rand());
  const total = weights.reduce((a, b) => a + b, 0);
  const shares = weights.map((w) => Math.floor((w / total) * 10_000));
  shares[count - 1] = 10_000 - shares.slice(0, -1).reduce((a, b) => a + b, 0);
  return times.map((at, i) => ({ at, shareBps: shares[i] ?? 0 }));
}

/**
 * The ZEC the next part pays, out of what the account holds now: its share of the parts still
 * to go. The last part, and a part that would leave less than a part's minimum behind, pays
 * everything, so nothing is ever stranded as dust in the private account.
 */
export function nextPartAmount(held: bigint, remaining: readonly PayoutPart[]): bigint {
  const [head] = remaining;
  if (!head || remaining.length <= 1) return held;
  const total = remaining.reduce((a, p) => a + BigInt(p.shareBps), 0n);
  if (total <= 0n) return held;
  const amount = (held * BigInt(head.shareBps)) / total;
  return held - amount < SPLIT_MIN_PART_ZAT ? held : amount;
}

/**
 * Encodes an Ethereum `personal_sign` signature the way the NEAR Intents verifier reads
 * ERC-191: `secp256k1:` plus base58 of r‖s‖v, with v normalized from 27/28 to 0/1.
 */
export function encodeErc191Signature(signature: Hex): string {
  const bytes = hexToBytes(signature);
  if (bytes.length !== 65)
    throw new Error(`expected a 65-byte signature, got ${String(bytes.length)}`);
  const v = bytes[64] ?? 0;
  const recovery = v >= 27 ? v - 27 : v;
  if (recovery !== 0 && recovery !== 1) throw new Error(`unexpected recovery byte ${String(v)}`);
  const out = new Uint8Array(bytes);
  out[64] = recovery;
  return `secp256k1:${base58.encode(out)}`;
}

export type PayoutIntentExpectation = {
  /** The account that must be signing: `confidentialAccountId(oneTimeAddress)`. */
  signerId: string;
  /** The payout quote's deposit address, which must be the transfer's only receiver. */
  depositAddress: string;
  /** The quote's input amount in ZEC base units; the intent may not move more. */
  maxAmount: bigint;
  now: number;
  /**
   * Epoch ms the quote stops being payable. The intent may not outlive it by more than
   * {@link PAYOUT_INTENT_MARGIN_MS}: after that the app quotes again, and an intent still
   * live then could fund the old quote as well as the new one.
   */
  quoteDeadline?: number;
};

/**
 * How long past its quote's deadline a payout intent may stay valid. The app waits this long
 * after the deadline before it takes a quote as dead and quotes again.
 */
export const PAYOUT_INTENT_MARGIN_MS = 5 * 60_000;

/**
 * Throws if `text` has an object with the same key twice. JSON.parse keeps the last one, but
 * a verifier that reads the first would see a different intent from the one checked here.
 * Only called after JSON.parse accepted the text, so the scanner can assume valid JSON.
 */
export function assertNoDuplicateKeys(text: string): void {
  const stack: { keys: Set<string> | null; expectKey: boolean }[] = [];
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      let j = i + 1;
      while (j < text.length && text[j] !== '"') j += text[j] === "\\" ? 2 : 1;
      const top = stack.at(-1);
      if (top?.keys && top.expectKey) {
        const key = JSON.parse(text.slice(i, j + 1)) as string;
        if (top.keys.has(key)) throw new Error(`duplicate key ${JSON.stringify(key)}`);
        top.keys.add(key);
        top.expectKey = false;
      }
      i = j;
    } else if (c === "{") {
      stack.push({ keys: new Set(), expectKey: true });
    } else if (c === "[") {
      stack.push({ keys: null, expectKey: false });
    } else if (c === "}" || c === "]") {
      stack.pop();
    } else if (c === ",") {
      const top = stack.at(-1);
      if (top?.keys) top.expectKey = true;
    }
  }
}

/** A NEAR Intents nonce: 32 bytes, base64 (versioned or plain). */
const NONCE = /^[A-Za-z0-9+/]{43}=$/;

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * Checks the intent 1Click asks the one-time key to sign before the key signs it. The
 * payload is built by 1Click's server, so the browser verifies it does exactly one thing:
 * move at most the quoted ZEC from this account to the quote's deposit address on the
 * private shard. Anything else is refused rather than signed: an unknown field at any
 * level, a key given twice, or a nonce that isn't 32 bytes.
 */
export function checkPayoutIntent(payload: string, expect: PayoutIntentExpectation): void {
  const fail = (why: string): never => {
    throw new Error(`Refusing to sign the payout intent: ${why}.`);
  };
  let parsed: unknown;
  try {
    parsed = JSON.parse(payload);
  } catch {
    throw new Error("1Click returned an intent that is not JSON.");
  }
  try {
    assertNoDuplicateKeys(payload);
  } catch (e) {
    fail(`it has a ${e instanceof Error ? e.message : "duplicate key"}`);
  }
  if (!isPlainObject(parsed)) return fail("it is not an object");
  const p = parsed;
  const TOP = ["signer_id", "verifying_contract", "deadline", "nonce", "intents"];
  const extra = Object.keys(p).find((k) => !TOP.includes(k));
  if (extra !== undefined) fail(`it has a field Underpass doesn't sign (${extra})`);
  if (p.verifying_contract !== CONFIDENTIAL_VERIFIER) fail("it is not for the private shard");
  if (p.signer_id !== expect.signerId) fail("it names a different signer");
  if (typeof p.nonce !== "string" || !NONCE.test(p.nonce)) fail("its nonce is malformed");
  const deadline = typeof p.deadline === "string" ? Date.parse(p.deadline) : NaN;
  if (!Number.isFinite(deadline) || deadline <= expect.now) fail("its deadline has passed");
  if (deadline > expect.now + 7 * 86_400_000) fail("its deadline is more than a week away");
  if (
    expect.quoteDeadline !== undefined &&
    deadline > expect.quoteDeadline + PAYOUT_INTENT_MARGIN_MS
  )
    fail("it stays valid after its quote expires");
  if (!Array.isArray(p.intents) || p.intents.length !== 1) fail("it is not a single intent");
  const intent = (p.intents as unknown[])[0];
  if (!isPlainObject(intent)) return fail("its intent is not an object");
  const INTENT = ["intent", "receiver_id", "tokens", "memo"];
  const extraIntent = Object.keys(intent).find((k) => !INTENT.includes(k));
  if (extraIntent !== undefined)
    fail(`its intent has a field Underpass doesn't sign (${extraIntent})`);
  if (intent.intent !== "transfer") fail("it is not a transfer");
  if (intent.receiver_id !== expect.depositAddress) fail("it pays someone other than the quote");
  if (intent.memo !== undefined && (typeof intent.memo !== "string" || intent.memo.length > 256))
    fail("its memo is malformed");
  const tokens = intent.tokens;
  if (!isPlainObject(tokens)) return fail("it lists no tokens");
  const entries = Object.entries(tokens);
  if (entries.length !== 1) fail("it moves more than one token");
  const [token, amount] = entries[0] as [string, unknown];
  // Confidential balances are wrapped as `imt:<minter>:<token>`; only the pinned minter's is ZEC.
  if (!isZecToken(token)) fail("it moves a token other than ZEC");
  if (typeof amount !== "string" || !/^\d+$/.test(amount)) fail("its amount is not a number");
  const value = BigInt(amount as string);
  if (value <= 0n || value > expect.maxAmount) fail("it moves more than the quoted amount");
}

/*
 * Reading the private balance. 1Click serves a Confidential Intents account's balances only
 * to a session the account's own key signed in to: an ERC-191 message with no intents, which
 * moves nothing. The message carries a versioned nonce bound to the verifier's current salt.
 */

/** The contract a 1Click sign-in message names; balances are read for the private shard. */
export const AUTH_VERIFYING_CONTRACT = "intents.near";

const NONCE_MAGIC = [0x56, 0x28, 0xf6, 0xc6] as const;

function u64le(value: bigint): Uint8Array {
  if (value < 0n || value >= 1n << 64n) throw new RangeError("u64 out of range");
  const out = new Uint8Array(8);
  let v = value;
  for (let i = 0; i < 8; i++) {
    out[i] = Number(v & 0xffn);
    v >>= 8n;
  }
  return out;
}

/**
 * NEAR Intents' versioned expirable nonce, base64: magic ‖ version 0 ‖ salt (4 bytes) ‖
 * deadline in ns (u64 LE) ‖ start time in ns (u64 LE) ‖ 7 random bytes. The verifier
 * rejects a salt that is not current and a start time far from its clock.
 */
export function encodeVersionedNonce(opts: {
  /** The verifier's `current_salt`, 4 bytes as 8 hex characters. */
  salt: string;
  deadlineMs: number;
  startMs: number;
  random7: Uint8Array;
}): string {
  if (!/^[0-9a-f]{8}$/i.test(opts.salt)) throw new Error("salt must be 4 bytes of hex");
  if (opts.random7.length !== 7) throw new Error("expected 7 random bytes");
  if (opts.deadlineMs <= opts.startMs) throw new RangeError("deadline must follow start");
  const ns = (ms: number) => BigInt(Math.floor(ms)) * 1_000_000n;
  const bytes = new Uint8Array(32);
  bytes.set(NONCE_MAGIC, 0);
  bytes[4] = 0;
  bytes.set(hexToBytes(`0x${opts.salt}`), 5);
  bytes.set(u64le(ns(opts.deadlineMs)), 9);
  bytes.set(u64le(ns(opts.startMs)), 17);
  bytes.set(opts.random7, 25);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

/**
 * The sign-in message a Confidential Intents account signs for 1Click: no intents, so it
 * authorizes nothing but reading. Key order matches what the verifier parses.
 */
export function authPayload(opts: { signerId: string; deadline: Date; nonce: string }): string {
  return JSON.stringify({
    signer_id: opts.signerId,
    verifying_contract: AUTH_VERIFYING_CONTRACT,
    deadline: opts.deadline.toISOString(),
    nonce: opts.nonce,
    intents: [],
  });
}

/**
 * The ZEC a 1Click balances response holds. ZEC may be listed bare or wrapped by the pinned
 * minter; anything malformed is refused rather than read as zero.
 */
export function heldZec(response: unknown): bigint {
  const list = (response as { balances?: unknown } | null)?.balances;
  if (!Array.isArray(list)) throw new Error("1Click returned balances in an unexpected format.");
  // One intent moves one token, so the payout can spend at most the largest single ZEC
  // balance. Adding wrapped balances from different minters together would overstate it, and
  // a token someone else credited to the account must not inflate it either.
  let best = 0n;
  for (const entry of list as unknown[]) {
    const { tokenId, available } = (entry ?? {}) as { tokenId?: unknown; available?: unknown };
    if (typeof tokenId !== "string" || typeof available !== "string" || !/^\d+$/.test(available))
      throw new Error("1Click returned a balance entry in an unexpected format.");
    if (!isZecToken(tokenId)) continue;
    const amount = BigInt(available);
    if (amount > best) best = amount;
  }
  return best;
}

/**
 * The minter that wraps ZEC on the private shard, from 1Click's live generate-intent reply
 * (Dec 18). Anyone can mint an `imt:` token naming ZEC underneath; only this minter's is ZEC.
 */
export const CONFIDENTIAL_ZEC_MINTER =
  "51e8f94d77b5e90dc9852ca6113771e11e8382ce69473a75e313e41665de7cbe";

/**
 * ZEC as 1Click holds it: the bare token, or wrapped once by the pinned minter on the private
 * shard. Anything else, another minter or a deeper wrapping included, is not counted or signed.
 */
export function isZecToken(tokenId: string): boolean {
  return (
    tokenId === ONE_CLICK_ASSETS.zec ||
    tokenId === `imt:${CONFIDENTIAL_ZEC_MINTER}:${ONE_CLICK_ASSETS.zec}`
  );
}
