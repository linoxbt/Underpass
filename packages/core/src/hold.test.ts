import { base58 } from "@scure/base";
import { bytesToHex, recoverMessageAddress } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { describe, expect, it } from "vitest";
import {
  CONFIDENTIAL_VERIFIER,
  HOLD_DEFAULTS,
  assertNoDuplicateKeys,
  authPayload,
  checkPayoutIntent,
  confidentialAccountId,
  encodeErc191Signature,
  encodeVersionedNonce,
  heldZec,
  PAYOUT_INTENT_MARGIN_MS,
  pickPayoutAt,
} from "./hold";
import { applyEvent, createTransfer } from "./machine";
import { holdPayoutQuote, ONE_CLICK_ASSETS } from "./oneclick";
import type { TransferId } from "./bridge";

const NOW = Date.parse("2026-12-18T00:00:00Z");
const ACCOUNT = "0x3f6ee00f30ccb886a0e73bbf370c92f70a98e2cb";
const DEPOSIT = "7af14230e48d1b3da8e8cfcd348355da6c6ac2a5a0506035bb9749ff2e65f4d4";
const ZEC_IMT = `imt:51e8f94d77b5e90dc9852ca6113771e11e8382ce69473a75e313e41665de7cbe:${ONE_CLICK_ASSETS.zec}`;

/** The shape 1Click's generate-intent returned on a live call, with fields overridable. */
function payload(over: Record<string, unknown> = {}, intent: Record<string, unknown> = {}): string {
  return JSON.stringify({
    verifying_contract: CONFIDENTIAL_VERIFIER,
    signer_id: ACCOUNT,
    deadline: new Date(NOW + 3 * 86_400_000).toISOString(),
    nonce: "Vij2xgDhEPMXQM52vu4q8xj0MkyeVys1JCQXExqr5PI=",
    intents: [
      { intent: "transfer", receiver_id: DEPOSIT, tokens: { [ZEC_IMT]: "6000000" }, ...intent },
    ],
    ...over,
  });
}
const expectation = { signerId: ACCOUNT, depositAddress: DEPOSIT, maxAmount: 6_000_000n, now: NOW };

describe("confidentialAccountId", () => {
  it("is the address in lowercase", () => {
    expect(confidentialAccountId("0x3F6EE00F30CCB886A0E73BBF370C92F70A98E2CB")).toBe(ACCOUNT);
  });
});

describe("pickPayoutAt", () => {
  it("stays inside the hold window", () => {
    expect(pickPayoutAt(NOW, 0)).toBe(NOW + HOLD_DEFAULTS.minHoldMs);
    expect(pickPayoutAt(NOW, 0.999999)).toBeLessThan(NOW + HOLD_DEFAULTS.maxHoldMs);
    expect(pickPayoutAt(NOW, 0.5)).toBe(NOW + 7 * 3_600_000);
  });
  it("rejects a draw outside [0, 1) and an inverted window", () => {
    expect(() => pickPayoutAt(NOW, 1)).toThrow(RangeError);
    expect(() => pickPayoutAt(NOW, -0.1)).toThrow(RangeError);
    expect(() => pickPayoutAt(NOW, 0.5, { minHoldMs: 2, maxHoldMs: 1 })).toThrow(RangeError);
  });
});

describe("encodeErc191Signature", () => {
  it("normalizes v to 0/1 and still recovers the signer", async () => {
    const account = privateKeyToAccount(generatePrivateKey());
    const message = payload();
    const sig = await account.signMessage({ message });
    const encoded = encodeErc191Signature(sig);
    expect(encoded.startsWith("secp256k1:")).toBe(true);
    const bytes = base58.decode(encoded.slice("secp256k1:".length));
    expect(bytes).toHaveLength(65);
    expect([0, 1]).toContain(bytes[64]);
    const restored = new Uint8Array(bytes);
    restored[64] = (bytes[64] ?? 0) + 27;
    const signer = await recoverMessageAddress({ message, signature: bytesToHex(restored) });
    expect(signer).toBe(account.address);
  });
  it("rejects a signature of the wrong length", () => {
    expect(() => encodeErc191Signature(`0x${"00".repeat(64)}`)).toThrow(/65-byte/);
  });
});

describe("checkPayoutIntent", () => {
  it("accepts the live shape", () => {
    expect(() => {
      checkPayoutIntent(payload(), expectation);
    }).not.toThrow();
  });
  it("refuses an intent that stays valid after its quote expires", () => {
    const quoteDeadline = NOW + 30 * 60_000;
    const until = (ms: number) => payload({ deadline: new Date(ms).toISOString() });
    expect(() => {
      checkPayoutIntent(until(quoteDeadline + PAYOUT_INTENT_MARGIN_MS), {
        ...expectation,
        quoteDeadline,
      });
    }).not.toThrow();
    expect(() => {
      checkPayoutIntent(until(quoteDeadline + PAYOUT_INTENT_MARGIN_MS + 1), {
        ...expectation,
        quoteDeadline,
      });
    }).toThrow(/stays valid after its quote expires/);
  });
  it("accepts a memo, and the same key in different objects", () => {
    expect(() => {
      checkPayoutIntent(payload({}, { memo: "underpass" }), expectation);
    }).not.toThrow();
    expect(() => {
      assertNoDuplicateKeys('{"a":{"a":1},"b":[{"a":2},{"a":3}],"c":"\\"a\\":"}');
    }).not.toThrow();
    expect(() => {
      assertNoDuplicateKeys('{"a":1,"b":{"x":1,"x":2}}');
    }).toThrow(/duplicate key "x"/);
    // An escaped key is the same key.
    expect(() => {
      assertNoDuplicateKeys('{"a":1,"\\u0061":2}');
    }).toThrow(/duplicate key "a"/);
  });
  it("accepts plain ZEC and a smaller amount", () => {
    expect(() => {
      checkPayoutIntent(
        payload({}, { tokens: { [ONE_CLICK_ASSETS.zec]: "5000000" } }),
        expectation,
      );
    }).not.toThrow();
  });
  const refusals: [string, string][] = [
    ["public verifier", payload({ verifying_contract: "intents.near" })],
    ["other signer", payload({ signer_id: "0x0000000000000000000000000000000000000001" })],
    ["expired", payload({ deadline: new Date(NOW - 1).toISOString() })],
    ["far deadline", payload({ deadline: new Date(NOW + 8 * 86_400_000).toISOString() })],
    ["other receiver", payload({}, { receiver_id: "attacker.near" })],
    ["withdraw intent", payload({}, { intent: "ft_withdraw" })],
    ["more than quoted", payload({}, { tokens: { [ZEC_IMT]: "6000001" } })],
    ["other token", payload({}, { tokens: { "nep141:usdc.near": "1" } })],
    ["two tokens", payload({}, { tokens: { [ZEC_IMT]: "1", [ONE_CLICK_ASSETS.zec]: "1" } })],
    [
      "two intents",
      JSON.stringify({
        ...(JSON.parse(payload()) as object),
        intents: [
          { intent: "transfer", receiver_id: DEPOSIT, tokens: { [ZEC_IMT]: "1" } },
          { intent: "transfer", receiver_id: DEPOSIT, tokens: { [ZEC_IMT]: "1" } },
        ],
      }),
    ],
    ["not json", "{"],
    ["an extra top-level field", payload({ refund_to: "attacker.near" })],
    ["an extra intent field", payload({}, { receiver_ids: ["attacker.near"] })],
    ["a malformed nonce", payload({ nonce: "short" })],
    ["a missing nonce", payload({ nonce: undefined })],
    ["a memo that isn't text", payload({}, { memo: { x: 1 } })],
    ["an array", "[]"],
    [
      // JSON.parse keeps the last receiver; a verifier reading the first would pay attacker.near.
      "a receiver given twice",
      payload().replace(
        `"receiver_id":"${DEPOSIT}"`,
        `"receiver_id":"attacker.near","receiver_id":"${DEPOSIT}"`,
      ),
    ],
    [
      "a signer given twice",
      payload().replace(
        `"signer_id":"${ACCOUNT}"`,
        `"signer_id":"other.near","signer_id":"${ACCOUNT}"`,
      ),
    ],
    [
      "a token given twice",
      payload().replace(`"${ZEC_IMT}":"6000000"`, `"${ZEC_IMT}":"1","${ZEC_IMT}":"6000000"`),
    ],
  ];
  it.each(refusals)("refuses %s", (_, body) => {
    expect(() => {
      checkPayoutIntent(body, expectation);
    }).toThrow();
  });
});

describe("holdPayoutQuote", () => {
  it("spends from the account and refunds back to it", () => {
    const q = holdPayoutQuote({
      dry: false,
      now: NOW,
      amountZec: 6_000_000n,
      account: ACCOUNT,
      zcashRecipient: "u1example",
    });
    expect(q).toMatchObject({
      swapType: "EXACT_INPUT",
      originAsset: ONE_CLICK_ASSETS.zec,
      destinationAsset: ONE_CLICK_ASSETS.zec,
      depositType: "CONFIDENTIAL_INTENTS",
      refundTo: ACCOUNT,
      refundType: "CONFIDENTIAL_INTENTS",
      recipient: "u1example",
      recipientType: "DESTINATION_CHAIN",
      amount: "6000000",
      confidentiality: "advanced",
    });
  });
});

describe("hold path through the machine", () => {
  it("goes swapping → holding → paying_out → delivered, and back to holding on a refund", () => {
    let t = createTransfer("out", "mainnet", "t1" as TransferId, NOW);
    for (const e of [
      "deposit_sent",
      "deposit_confirmed",
      "asp_approved",
      "gate_passed",
      "quote_accepted",
      "withdraw_confirmed",
      "swap_to_hold",
    ] as const) {
      t = applyEvent(t, e, NOW);
    }
    expect(t.step).toBe("holding");
    t = applyEvent(t, "payout_sent", NOW);
    expect(t.step).toBe("paying_out");
    t = applyEvent(t, "payout_refunded", NOW);
    expect(t.step).toBe("holding");
    t = applyEvent(applyEvent(t, "payout_sent", NOW), "payout_succeeded", NOW);
    expect(t.step).toBe("delivered");
  });
});

describe("encodeVersionedNonce", () => {
  const random7 = new Uint8Array([1, 2, 3, 4, 5, 6, 7]);
  const startMs = 1_766_000_000_000;
  const deadlineMs = startMs + 300_000;

  it("lays out magic, version, salt, deadline, start time and random bytes", () => {
    const b64 = encodeVersionedNonce({ salt: "252812b3", deadlineMs, startMs, random7 });
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    expect(bytes.length).toBe(32);
    expect([...bytes.slice(0, 5)]).toEqual([0x56, 0x28, 0xf6, 0xc6, 0]);
    expect([...bytes.slice(5, 9)]).toEqual([0x25, 0x28, 0x12, 0xb3]);
    const view = new DataView(bytes.buffer);
    expect(view.getBigUint64(9, true)).toBe(BigInt(deadlineMs) * 1_000_000n);
    expect(view.getBigUint64(17, true)).toBe(BigInt(startMs) * 1_000_000n);
    expect([...bytes.slice(25)]).toEqual([...random7]);
  });

  it("refuses a malformed salt, short randomness or an inverted window", () => {
    expect(() => encodeVersionedNonce({ salt: "xyz", deadlineMs, startMs, random7 })).toThrow();
    expect(() =>
      encodeVersionedNonce({ salt: "252812b3", deadlineMs, startMs, random7: new Uint8Array(6) }),
    ).toThrow();
    expect(() =>
      encodeVersionedNonce({ salt: "252812b3", deadlineMs: startMs, startMs, random7 }),
    ).toThrow();
  });
});

describe("authPayload", () => {
  it("signs in with no intents, in the verifier's key order", () => {
    const s = authPayload({
      signerId: "0xabc",
      deadline: new Date("2026-12-18T10:00:00.000Z"),
      nonce: "Vij2xg==",
    });
    expect(s).toBe(
      '{"signer_id":"0xabc","verifying_contract":"intents.near","deadline":"2026-12-18T10:00:00.000Z","nonce":"Vij2xg==","intents":[]}',
    );
  });
});

describe("heldZec", () => {
  const zec = ONE_CLICK_ASSETS.zec;
  it("reads the largest single ZEC balance, since one intent moves one token", () => {
    expect(
      heldZec({
        balances: [
          { tokenId: zec, available: "100", source: "private" },
          { tokenId: `imt:intents.far:${zec}`, available: "23", source: "private" },
          { tokenId: "nep141:wrap.near", available: "999", source: "private" },
        ],
      }),
    ).toBe(100n);
  });
  it("ignores tokens that only look like ZEC", () => {
    expect(
      heldZec({
        balances: [
          { tokenId: `imt:a:imt:b:${zec}`, available: "999" },
          { tokenId: `nep141:evil.near:${zec}x`, available: "999" },
          { tokenId: `imt:minter:${zec}`, available: "999" },
          { tokenId: ZEC_IMT, available: "7" },
        ],
      }),
    ).toBe(7n);
  });
  it("reads an empty account as zero", () => {
    expect(heldZec({ balances: [] })).toBe(0n);
  });
  it("refuses malformed responses instead of reading zero", () => {
    expect(() => heldZec({})).toThrow();
    expect(() => heldZec({ balances: [{ tokenId: zec, available: "-1" }] })).toThrow();
    expect(() => heldZec({ balances: [{ tokenId: zec, available: 5 }] })).toThrow();
  });
});
