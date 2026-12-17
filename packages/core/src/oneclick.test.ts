import { describe, expect, it } from "vitest";
import { bridgeInQuote, bridgeOutQuote, ONE_CLICK_ASSETS, swapOutcome } from "./oneclick";

const now = Date.UTC(2026, 11, 17);

describe("1Click quote bodies", () => {
  it("bridge out pays a Zcash address, refunds to the one-time BSC address", () => {
    const q = bridgeOutQuote({
      dry: false,
      now,
      amountWei: 123n,
      zcashRecipient: "u1abc",
      refundTo: "0xRefund",
    });
    expect(q).toMatchObject({
      swapType: "EXACT_INPUT",
      originAsset: ONE_CLICK_ASSETS.bnb,
      destinationAsset: ONE_CLICK_ASSETS.zec,
      amount: "123",
      recipient: "u1abc",
      recipientType: "DESTINATION_CHAIN",
      refundTo: "0xRefund",
      confidentiality: "advanced",
    });
    expect(Date.parse(q.deadline) - now).toBe(30 * 60 * 1000);
  });

  it("bridge out with a hold pays the Confidential Intents account", () => {
    const q = bridgeOutQuote({
      dry: true,
      now,
      amountWei: 1n,
      zcashRecipient: "u1abc",
      refundTo: "0x1",
      hold: { nearAccount: "abc.near" },
    });
    expect(q).toMatchObject({ recipient: "abc.near", recipientType: "CONFIDENTIAL_INTENTS" });
  });

  it("bridge in asks for an exact BNB output", () => {
    const q = bridgeInQuote({
      dry: true,
      now,
      bnbOutWei: 10n ** 17n,
      oneTimeBscAddress: "0xOne",
      zcashRefundTo: "u1me",
    });
    expect(q).toMatchObject({
      swapType: "EXACT_OUTPUT",
      originAsset: ONE_CLICK_ASSETS.zec,
      destinationAsset: ONE_CLICK_ASSETS.bnb,
      amount: "100000000000000000",
      recipient: "0xOne",
      refundTo: "u1me",
    });
  });

  it("maps execution statuses to outcomes", () => {
    expect(swapOutcome("SUCCESS")).toBe("success");
    expect(swapOutcome("REFUNDED")).toBe("refunded");
    expect(swapOutcome("FAILED")).toBe("failed");
    expect(swapOutcome("PROCESSING")).toBe("pending");
  });
});
