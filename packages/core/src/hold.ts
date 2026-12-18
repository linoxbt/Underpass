import { base58 } from "@scure/base";
import { hexToBytes, type Address, type Hex } from "viem";
import { ONE_CLICK_ASSETS } from "./oneclick";

/**
 * The private-shard hold (Phase 10). Bridge out can stop the swap inside a Confidential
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
};

/**
 * Checks the intent 1Click asks the one-time key to sign before the key signs it. The
 * payload is built by 1Click's server, so the browser verifies it does exactly one thing:
 * move at most the quoted ZEC from this account to the quote's deposit address on the
 * private shard. Anything else is refused rather than signed.
 */
export function checkPayoutIntent(payload: string, expect: PayoutIntentExpectation): void {
  let parsed: unknown;
  try {
    parsed = JSON.parse(payload);
  } catch {
    throw new Error("1Click returned an intent that is not JSON.");
  }
  const p = parsed as {
    verifying_contract?: unknown;
    signer_id?: unknown;
    deadline?: unknown;
    intents?: unknown;
  };
  const fail = (why: string): never => {
    throw new Error(`Refusing to sign the payout intent: ${why}.`);
  };
  if (p.verifying_contract !== CONFIDENTIAL_VERIFIER) fail("it is not for the private shard");
  if (p.signer_id !== expect.signerId) fail("it names a different signer");
  const deadline = typeof p.deadline === "string" ? Date.parse(p.deadline) : NaN;
  if (!Number.isFinite(deadline) || deadline <= expect.now) fail("its deadline has passed");
  if (deadline > expect.now + 7 * 86_400_000) fail("its deadline is more than a week away");
  if (!Array.isArray(p.intents) || p.intents.length !== 1) fail("it is not a single intent");
  const intent = (p.intents as unknown[])[0] as {
    intent?: unknown;
    receiver_id?: unknown;
    tokens?: unknown;
  };
  if (intent.intent !== "transfer") fail("it is not a transfer");
  if (intent.receiver_id !== expect.depositAddress) fail("it pays someone other than the quote");
  const tokens = intent.tokens;
  if (typeof tokens !== "object" || tokens === null) fail("it lists no tokens");
  const entries = Object.entries(tokens as Record<string, unknown>);
  if (entries.length !== 1) fail("it moves more than one token");
  const [token, amount] = entries[0] as [string, unknown];
  // Confidential balances are wrapped as `imt:<minter>:<token>`; the token underneath is ZEC.
  if (token !== ONE_CLICK_ASSETS.zec && !token.endsWith(`:${ONE_CLICK_ASSETS.zec}`)) {
    fail("it moves a token other than ZEC");
  }
  if (typeof amount !== "string" || !/^\d+$/.test(amount)) fail("its amount is not a number");
  const value = BigInt(amount as string);
  if (value <= 0n || value > expect.maxAmount) fail("it moves more than the quoted amount");
}
