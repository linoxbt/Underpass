import { bridgeInQuote, bridgeOutQuote } from "@underpass/core";
import { describe, expect, it } from "vitest";
import inRes from "../../../../packages/core/src/fixtures/oneclick-quote-in.json";
import outRes from "../../../../packages/core/src/fixtures/oneclick-quote-out.json";
import { acceptQuote, OneClickError } from "./oneclick";

/** Live dry-quote responses from Dec 18, signed by 1Click's quote manager key. */
const NOW = Date.parse("2026-12-18T06:00:10Z");
const out = outRes.quoteRequest;
const sentOut = bridgeOutQuote({
  dry: true,
  now: NOW,
  amountWei: BigInt(out.amount),
  zcashRecipient: out.recipient,
  refundTo: out.refundTo,
});

describe("acceptQuote", () => {
  it("accepts live quotes in both directions", () => {
    expect(acceptQuote(outRes, sentOut, NOW).amountOut).toBe(6_613_323n);
    const inq = inRes.quoteRequest;
    const sentIn = bridgeInQuote({
      dry: true,
      now: NOW,
      bnbOutWei: BigInt(inq.amount),
      oneTimeBscAddress: inq.recipient,
      zcashRefundTo: inq.refundTo,
    });
    expect(acceptQuote(inRes, sentIn, NOW).amountIn).toBe(1_424_599n);
  });

  it("refuses a quote whose signed fields were changed", () => {
    const tampered = structuredClone(outRes);
    tampered.quote.amountOut = "7000000";
    expect(() => acceptQuote(tampered, sentOut, NOW)).toThrow(/signature/);
  });

  it("refuses a validly signed quote for someone else's request", () => {
    const other = { ...sentOut, recipient: "t1Rv4exT7bqhZqi2j7xz8bUHDMxwosrjADU" };
    expect(() => acceptQuote(outRes, other, NOW)).toThrow(OneClickError);
    expect(() => acceptQuote(outRes, other, NOW)).toThrow(/recipient/);
  });

  it("refuses an unsigned body", () => {
    const unsigned: Partial<typeof outRes> = structuredClone(outRes);
    delete unsigned.signature;
    expect(() => acceptQuote(unsigned, sentOut, NOW)).toThrow(/signature/);
  });
});
