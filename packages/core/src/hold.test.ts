import { base58 } from "@scure/base";
import { bytesToHex, recoverMessageAddress } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { describe, expect, it } from "vitest";
import {
  CONFIDENTIAL_VERIFIER,
  HOLD_DEFAULTS,
  checkPayoutIntent,
  confidentialAccountId,
  encodeErc191Signature,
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
