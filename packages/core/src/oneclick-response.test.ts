import { describe, expect, it } from "vitest";
import inRes from "./fixtures/oneclick-quote-in.json";
import lowRes from "./fixtures/oneclick-quote-low.json";
import outRes from "./fixtures/oneclick-quote-out.json";
import { bridgeInQuote, bridgeOutQuote, type QuoteBody } from "./oneclick";
import {
  QuoteCheckError,
  checkQuote,
  checkStatus,
  describeOneClickFailure,
} from "./oneclick-response";

/**
 * The fixtures are live 1Click responses to dry quotes for throwaway addresses (Dec 18), so
 * these tests pin the shapes the API really returns.
 */
const NOW = Date.parse("2026-12-18T06:00:10Z");
const outEcho = outRes.quoteRequest;
const inEcho = inRes.quoteRequest;

const sentOut: QuoteBody = bridgeOutQuote({
  dry: true,
  now: NOW,
  amountWei: BigInt(outEcho.amount),
  zcashRecipient: outEcho.recipient,
  refundTo: outEcho.refundTo,
});
const sentIn: QuoteBody = bridgeInQuote({
  dry: true,
  now: NOW,
  bnbOutWei: BigInt(inEcho.amount),
  oneTimeBscAddress: inEcho.recipient,
  zcashRefundTo: inEcho.refundTo,
});

const clone = <T>(v: T): T => structuredClone(v);

/** The out fixture as a live (non-dry) quote would come back. */
function liveOut() {
  const res = clone(outRes) as typeof outRes & {
    quote: typeof outRes.quote & { depositAddress?: string; deadline?: string };
  };
  res.quoteRequest.dry = false;
  res.quote.depositAddress = "0x1111111111111111111111111111111111111111";
  res.quote.deadline = "2026-12-18T06:29:45.000Z";
  return res;
}

describe("checkQuote on live responses", () => {
  it("accepts the bridge-out dry quote", () => {
    const q = checkQuote(outRes, sentOut, NOW);
    expect(q.amountIn).toBe(BigInt(outEcho.amount));
    expect(q.amountOut).toBe(6_613_323n);
    expect(q.minAmountOut).toBe(6_547_189n);
    expect(q.seconds).toBe(150);
    expect(q.depositAddress).toBeUndefined();
  });

  it("accepts the bridge-in EXACT_OUTPUT dry quote", () => {
    const q = checkQuote(inRes, sentIn, NOW);
    expect(q.amountOut).toBe(BigInt(inEcho.amount));
    expect(q.amountIn).toBe(1_424_599n);
  });

  it("matches EVM addresses whatever their checksum casing", () => {
    const res = clone(outRes);
    res.quoteRequest.refundTo = res.quoteRequest.refundTo.toLowerCase();
    expect(() => checkQuote(res, sentOut, NOW)).not.toThrow();
  });

  it("accepts a live quote with a deposit address and a future deadline", () => {
    const q = checkQuote(liveOut(), { ...sentOut, dry: false }, NOW);
    expect(q.depositAddress).toBe("0x1111111111111111111111111111111111111111");
  });
});

describe("checkQuote refuses", () => {
  const cases: [string, (r: ReturnType<typeof liveOut>) => void, RegExp][] = [
    ["a different recipient", (r) => (r.quoteRequest.recipient = "t1Other"), /recipient/],
    [
      "a different refund address",
      (r) => (r.quoteRequest.refundTo = "0x2222222222222222222222222222222222222222"),
      /refund address/,
    ],
    ["a different amount", (r) => (r.quoteRequest.amount = "1"), /amount/],
    [
      "a different asset",
      (r) => (r.quoteRequest.destinationAsset = "nep141:wrap.near"),
      /destination/,
    ],
    [
      "confidentiality dropped",
      (r) => (r.quoteRequest.confidentiality = "public"),
      /confidentiality/,
    ],
    ["a dry quote when a live one was asked", (r) => (r.quoteRequest.dry = true), /dry/],
    ["a missing deposit address", (r) => delete r.quote.depositAddress, /deposit address/],
    ["an expired deadline", (r) => (r.quote.deadline = "2026-12-18T05:00:00.000Z"), /expired/],
    ["no deadline", (r) => delete r.quote.deadline, /no deadline/],
    [
      "a deadline too close to fund safely",
      (r) => (r.quote.deadline = "2026-12-18T06:10:00.000Z"),
      /too soon/,
    ],
    ["a deposit memo", (r) => ((r.quote as { depositMemo?: string }).depositMemo = "42"), /memo/],
    ["a minimum above the output", (r) => (r.quote.minAmountOut = "99999999"), /impossible/],
    ["a minimum below the slippage", (r) => (r.quote.minAmountOut = "1"), /slippage/],
    ["a non-numeric amount", (r) => (r.quote.amountOut = "6.6"), /can't read/],
    ["an input other than requested", (r) => (r.quote.amountIn = "5"), /input amount/],
  ];
  it.each(cases)("%s", (_, mutate, message) => {
    const res = liveOut();
    mutate(res);
    expect(() => checkQuote(res, { ...sentOut, dry: false }, NOW)).toThrow(QuoteCheckError);
    expect(() => checkQuote(res, { ...sentOut, dry: false }, NOW)).toThrow(message);
  });

  it("an EXACT_OUTPUT quote for a different output", () => {
    const res = clone(inRes);
    res.quote.amountOut = "20000000000000000";
    res.quote.minAmountOut = "20000000000000000";
    expect(() => checkQuote(res, sentIn, NOW)).toThrow(/output amount/);
  });

  it("an error body", () => {
    expect(() => checkQuote(lowRes, sentOut, NOW)).toThrow(QuoteCheckError);
  });
});

describe("checkStatus", () => {
  it("reads a finished swap", () => {
    const s = checkStatus({
      status: "SUCCESS",
      swapDetails: {
        amountOut: "6613323",
        destinationChainTxHashes: [{ hash: "abc", explorerUrl: "" }],
      },
    });
    expect(s).toEqual({
      status: "SUCCESS",
      known: true,
      amountOut: 6_613_323n,
      refundedAmount: undefined,
      payoutTxHash: "abc",
      confidentiality: undefined,
    });
  });

  it("reads the confidentiality of the quote 1Click ran, and nothing odd in its place", () => {
    const st = (confidentiality: unknown) =>
      checkStatus({ status: "SUCCESS", quoteResponse: { quoteRequest: { confidentiality } } })
        .confidentiality;
    expect(st("advanced")).toBe("advanced");
    expect(st("public")).toBe("public");
    expect(st("[x](https://evil.example)")).toBeUndefined();
    expect(st(7)).toBeUndefined();
    expect(checkStatus({ status: "SUCCESS", quoteResponse: "?" }).status).toBe("SUCCESS");
  });
  it("reads a refund", () => {
    const s = checkStatus({ status: "REFUNDED", swapDetails: { refundedAmount: "42" } });
    expect(s.refundedAmount).toBe(42n);
  });
  it("treats a status it doesn't know as still processing", () => {
    expect(checkStatus({ status: "SOMETHING_NEW" })).toMatchObject({
      status: "PROCESSING",
      known: false,
    });
  });
  it("refuses a body without a status", () => {
    expect(() => checkStatus({ message: "nope" })).toThrow(QuoteCheckError);
  });
});

describe("describeOneClickFailure", () => {
  it("explains the live no-liquidity error and doesn't retry it", () => {
    expect(describeOneClickFailure(400, lowRes)).toMatchObject({
      retryable: false,
      detail: "No liquidity available",
    });
  });
  it.each([
    [undefined, true],
    [429, true],
    [502, true],
    [404, true],
    [401, false],
    [400, false],
  ] as const)("HTTP %s retryable: %s", (status, retryable) => {
    expect(describeOneClickFailure(status, { message: "x" }).retryable).toBe(retryable);
  });
  it("names a rejected recipient", () => {
    expect(describeOneClickFailure(400, { message: "recipient is not valid" }).message).toMatch(
      /recipient/,
    );
  });
});
