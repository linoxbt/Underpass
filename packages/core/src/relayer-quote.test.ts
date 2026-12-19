import { describe, expect, it } from "vitest";
import {
  checkSwapQuote,
  checkWithdrawQuote,
  parseRelayerFeeQuote,
  RelayerQuoteError,
  withdrawAmountFor,
  type CommittedWithdrawQuote,
} from "./relayer-quote";

const NATIVE = "0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE";
const ME = "0x000000000000000000000000000000000000dEaD";
const NOTE = 20_000_000_000_000_000n; // 0.02 BNB

// Live uncommitted /receive quote for 0.02 BNB, Dec 18, 2026.
const estimate = parseRelayerFeeQuote({
  feeAmount: "81000000000000",
  gasPrice: "50000000",
  txCost: "1220000",
  amountSent: "20081000000000000",
  amountReceived: "20000000000000000",
});

const AMOUNT = NOTE - 81_000_000_000_000n;
const FEE = 80_919_000_000_000n; // 10 bps of AMOUNT plus the same gas

const committed = (over: Partial<CommittedWithdrawQuote["feeCommitment"]> = {}, top = {}) => {
  const base = {
    feeAmount: FEE.toString(),
    amountSent: (AMOUNT + FEE).toString(),
    amountReceived: AMOUNT.toString(),
  };
  return {
    ...base,
    ...top,
    feeCommitment: { ...base, recipient: ME, asset: NATIVE, expiration: 1_000_060_000, ...over },
  };
};
const expect_ = {
  noteValue: NOTE,
  amount: AMOUNT,
  recipient: ME,
  asset: NATIVE,
  now: 1_000_000_000,
  minLifeMs: 25_000,
};

describe("fee quote numbers", () => {
  it("refuses a JSON number too large to be exact", () => {
    expect(() =>
      parseRelayerFeeQuote({ feeAmount: 2 ** 60, amountSent: 2 ** 61, amountReceived: 2 ** 60 }),
    ).toThrow(/malformed/);
    expect(parseRelayerFeeQuote({ feeAmount: 1, amountSent: 3, amountReceived: 2 }).feeAmount).toBe(
      1n,
    );
  });
});

describe("parseRelayerFeeQuote", () => {
  it("reads the live quote", () => {
    expect(estimate.feeAmount).toBe(81_000_000_000_000n);
  });
  it("refuses a quote that doesn't add up, or is malformed", () => {
    expect(() =>
      parseRelayerFeeQuote({ feeAmount: "1", amountSent: "5", amountReceived: "3" }),
    ).toThrow(/add up/);
    expect(() => parseRelayerFeeQuote({ feeAmount: "x" })).toThrow(RelayerQuoteError);
  });
});

describe("withdrawAmountFor", () => {
  it("asks for the note minus the full-value fee", () => {
    expect(withdrawAmountFor(NOTE, estimate)).toBe(AMOUNT);
  });
  it("refuses a fee above 3% of the note, as retryable", () => {
    const big = parseRelayerFeeQuote({
      feeAmount: "700000000000000",
      amountSent: "20700000000000000",
      amountReceived: "20000000000000000",
    });
    try {
      withdrawAmountFor(NOTE, big);
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(RelayerQuoteError);
      expect((e as RelayerQuoteError).retryable).toBe(true);
      expect((e as Error).message).toMatch(/3\.50%.*3% limit/);
    }
  });
  it("refuses an empty note", () => {
    expect(() => withdrawAmountFor(0n, estimate)).toThrow(/empty/);
  });
});

describe("checkWithdrawQuote", () => {
  it("accepts a quote that fits in the note with time to spare", () => {
    const r = checkWithdrawQuote(committed(), expect_);
    expect(r).toEqual({ fee: FEE, received: AMOUNT, sent: AMOUNT + FEE, expiresAt: 1_000_060_000 });
    expect(NOTE - r.sent).toBe(81_000_000_000n); // change left in the pool: 81 gwei
  });

  it.each([
    [
      "another recipient",
      committed({ recipient: "0x0000000000000000000000000000000000000001" }),
      /different address/,
      false,
    ],
    [
      "another asset",
      committed({ asset: "0x55d398326f99059fF775485246999027B3197955" }),
      /different asset/,
      false,
    ],
    ["a commitment that disagrees", committed({ feeAmount: "1" }), /does not match/, false],
    [
      "another amount",
      committed(
        { amountReceived: "1", amountSent: (1n + FEE).toString() },
        { amountReceived: "1", amountSent: (1n + FEE).toString() },
      ),
      /different amount/,
      false,
    ],
    ["a quote about to expire", committed({ expiration: 1_000_010_000 }), /expire/, true],
  ])("refuses %s", (_, q, msg, retryable) => {
    try {
      checkWithdrawQuote(q, expect_);
      expect.unreachable();
    } catch (e) {
      expect((e as Error).message).toMatch(msg);
      expect((e as RelayerQuoteError).retryable).toBe(retryable);
    }
  });

  it("asks again when gas rose so the quote no longer fits in the note", () => {
    const fee = 90_000_000_000_000n;
    const q = committed(
      { feeAmount: fee.toString(), amountSent: (AMOUNT + fee).toString() },
      { feeAmount: fee.toString(), amountSent: (AMOUNT + fee).toString() },
    );
    expect(() => checkWithdrawQuote(q, expect_)).toThrow(/rose/);
  });
});

describe("checkSwapQuote", () => {
  const e = { noteValue: 10n ** 17n, now: 1_000_000, minLifeMs: 25_000 };
  const ok = {
    feeAmount: "1000000000000000",
    minOutputAmount: "50000000000000000000",
    expiration: 1_060_000,
  };

  it("accepts a sane quote", () => {
    expect(checkSwapQuote(ok, e)).toEqual({
      fee: 10n ** 15n,
      minOut: 5n * 10n ** 19n,
      expiresAt: 1_060_000,
    });
  });

  it("refuses a fee over 5% of the note", () => {
    expect(() => checkSwapQuote({ ...ok, feeAmount: String(6n * 10n ** 15n) }, e)).toThrow(
      /fee is too high/,
    );
  });

  it("refuses a zero minimum", () => {
    expect(() => checkSwapQuote({ ...ok, minOutputAmount: "0" }, e)).toThrow(/no minimum/);
  });

  it("asks again when the quote is about to expire", () => {
    try {
      checkSwapQuote({ ...ok, expiration: 1_010_000 }, e);
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(RelayerQuoteError);
      expect((err as RelayerQuoteError).retryable).toBe(true);
    }
  });
});
