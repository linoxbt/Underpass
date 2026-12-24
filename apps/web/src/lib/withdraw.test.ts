import { FeeCommitmentExpired } from "@0xbow/privacy-pools-v2-sdk";
import { parseRelayerFeeQuote, RelayerQuoteError } from "@underpass/core";
import { beforeEach, describe, expect, it, vi } from "vitest";

const NATIVE = "0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE";
const ME = "0x000000000000000000000000000000000000dEaD";
const NOTE = 20_000_000_000_000_000n;
const GAS = 61_000_000_000_000n; // 1.22M gas at 0.05 gwei, as quoted live on Dec 18
const fee = (amount: bigint) => GAS + amount / 1000n; // + 10 bps

const USDT = "0x55d398326f99059fF775485246999027B3197955";
vi.mock("./network", () => ({
  network: { privacyPools: { nativeAsset: NATIVE, usdt: USDT }, unavailable: {} },
}));
let swapLimit: bigint | null = 400_000_000_000_000_000n;
vi.mock("./relayer-details", () => ({ swapLimitWei: () => Promise.resolve(swapLimit) }));
let gasBump = 0n;
const estimateRelayerFee = vi.fn((amount: bigint) => {
  const f = fee(amount);
  return Promise.resolve(
    parseRelayerFeeQuote({
      feeAmount: f.toString(),
      amountSent: (amount + f).toString(),
      amountReceived: amount.toString(),
    }),
  );
});
vi.mock("./relayer", () => ({
  estimateRelayerFee,
  loadRelayer: () => Promise.resolve({ info: { chainId: 56 } }),
}));

const { failedBeforeRelay, prepareRelayedSwap, prepareRelayedWithdraw, stillRelayable } =
  await import("./withdraw");

function fakePool(life: () => number) {
  return {
    prepareWithdraw: vi.fn(
      ({ amount, recipientAddress }: { amount: string; recipientAddress: string }) => {
        const a = BigInt(amount);
        const f = fee(a) + gasBump;
        const q = {
          feeAmount: f.toString(),
          amountSent: (a + f).toString(),
          amountReceived: a.toString(),
        };
        return Promise.resolve({
          relayerOptions: [
            {
              selectedQuote: {
                quote: {
                  ...q,
                  feeCommitment: {
                    ...q,
                    recipient: recipientAddress,
                    asset: NATIVE,
                    expiration: Date.now() + life(),
                  },
                },
              },
            },
          ],
        });
      },
    ),
  };
}

const note = { commitment: "0xc0ffee", value: `0x${NOTE.toString(16)}` } as const;

beforeEach(() => {
  gasBump = 0n;
  estimateRelayerFee.mockClear();
});

describe("prepareRelayedWithdraw", () => {
  it("withdraws the note minus the fee, leaving only gwei of change", async () => {
    const pool = fakePool(() => 60_000);
    const p = await prepareRelayedWithdraw(pool as never, note, ME, 40_000);
    expect(p.amount).toBe(NOTE - fee(NOTE));
    expect(p.amount + p.fee).toBeLessThanOrEqual(NOTE);
    expect(NOTE - p.amount - p.fee).toBe(81_000_000_000n);
    expect(stillRelayable(p)).toBe(true);
  });

  it("quotes again when the fee rose past the note, then gives up after three tries", async () => {
    gasBump = 1_000_000_000_000n;
    const pool = fakePool(() => 60_000);
    await expect(prepareRelayedWithdraw(pool as never, note, ME, 40_000)).rejects.toThrow(/rose/);
    expect(pool.prepareWithdraw).toHaveBeenCalledTimes(3);
  });

  it("quotes again when the commitment is too close to expiry", async () => {
    let life = 10_000;
    const pool = fakePool(() => (life += 40_000) - 40_000);
    const p = await prepareRelayedWithdraw(pool as never, note, ME, 40_000);
    expect(pool.prepareWithdraw).toHaveBeenCalledTimes(2);
    expect(p.expiresAt - Date.now()).toBeGreaterThanOrEqual(40_000);
  });

  it("does not retry a quote that pays someone else", async () => {
    const pool = fakePool(() => 60_000);
    pool.prepareWithdraw.mockImplementationOnce(async (args) => {
      const r = await fakePool(() => 60_000).prepareWithdraw(args);
      r.relayerOptions[0]!.selectedQuote.quote.feeCommitment.recipient =
        "0x0000000000000000000000000000000000000001";
      return r;
    });
    await expect(prepareRelayedWithdraw(pool as never, note, ME, 40_000)).rejects.toThrow(
      /different address/,
    );
    expect(pool.prepareWithdraw).toHaveBeenCalledTimes(1);
  });
});

describe("failedBeforeRelay", () => {
  it("knows the SDK's pre-send errors from a relay that may have gone out", () => {
    expect(failedBeforeRelay(new FeeCommitmentExpired("x"))).toBe(true);
    expect(failedBeforeRelay(new RelayerQuoteError("x", true))).toBe(true);
    expect(failedBeforeRelay(new Error("socket hang up"))).toBe(false);
  });
});

describe("prepareRelayedSwap", () => {
  const SWAP_FEE = 120_000_000_000_000n;
  const swapPool = (life = 60_000) => ({
    prepareSwapQuote: vi.fn((p: { amount: string; recipientAddress: string }) =>
      Promise.resolve({
        selectedQuote: { quote: { feeCommitment: { expiration: Date.now() + life } } },
        swapCalldata: "0xca11",
        minOutputAmount: "0xa688906bd8b00000", // 12 USDT
        feeAmount: SWAP_FEE.toString(),
        netAmount: `0x${(BigInt(p.amount) - SWAP_FEE).toString(16)}`,
        estimatedOutput: "12100000000000000000",
        swapTarget: "0x1111111111111111111111111111111111111111",
        approvalAddress: "0x2222222222222222222222222222222222222222",
      }),
    ),
  });
  const note = { commitment: "0x01" as const, value: `0x${NOTE.toString(16)}` as const };
  // 0.01988 BNB at 608.65 USD is 12.1 USDT, LI.FI's estimate above.
  const price = (usd: number) => () =>
    Promise.resolve({ price: BigInt(Math.round(usd * 1e8)), decimals: 8 });
  const atMarket = price(608.65);

  beforeEach(() => {
    swapLimit = 400_000_000_000_000_000n;
  });

  it("quotes the whole note and relays the net amount to USDT", async () => {
    const pool = swapPool();
    const p = await prepareRelayedSwap(pool as never, note, ME, 25_000, atMarket);
    const asked = pool.prepareSwapQuote.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(BigInt(asked.amount as string)).toBe(NOTE);
    expect(asked.outputToken).toBe(USDT);
    expect(asked.dustRecipient).toBe(ME);
    expect(BigInt(p.params.amount)).toBe(NOTE - SWAP_FEE);
    expect(p.params.outputToken).toBe(USDT);
    expect(p.minOut).toBe(12_000_000_000_000_000_000n);
    expect(p.estimatedOut).toBe(12_100_000_000_000_000_000n);
    expect(Number(p.referenceOut) / 1e18).toBeCloseTo(12.1, 3);
    expect(p.fee).toBe(SWAP_FEE);
  });

  it("refuses a quote more than 3% from Chainlink's price, after asking again", async () => {
    const pool = swapPool();
    await expect(prepareRelayedSwap(pool as never, note, ME, 25_000, price(700))).rejects.toThrow(
      /3% from the market/,
    );
    expect(pool.prepareSwapQuote).toHaveBeenCalledTimes(3);
  });

  it("refuses a minimum further under the estimate than 1%", async () => {
    const pool = swapPool();
    pool.prepareSwapQuote.mockImplementation((p: { amount: string; recipientAddress: string }) =>
      Promise.resolve({
        selectedQuote: { quote: { feeCommitment: { expiration: Date.now() + 60_000 } } },
        swapCalldata: "0xca11",
        minOutputAmount: "0x1", // LI.FI could set any floor before
        feeAmount: SWAP_FEE.toString(),
        netAmount: `0x${(BigInt(p.amount) - SWAP_FEE).toString(16)}`,
        estimatedOutput: "12100000000000000000",
        swapTarget: "0x1111111111111111111111111111111111111111",
        approvalAddress: "0x2222222222222222222222222222222222222222",
      }),
    );
    await expect(prepareRelayedSwap(pool as never, note, ME, 25_000, atMarket)).rejects.toThrow(
      /slippage/,
    );
  });

  it("refuses a note over the relayer's swap limit", async () => {
    swapLimit = 10_000_000_000_000_000n;
    await expect(
      prepareRelayedSwap(swapPool() as never, note, ME, 25_000, atMarket),
    ).rejects.toThrow(/up to 0.01 BNB/);
  });

  it("refuses when the relayer swaps nothing", async () => {
    swapLimit = null;
    await expect(
      prepareRelayedSwap(swapPool() as never, note, ME, 25_000, atMarket),
    ).rejects.toThrow(/isn't swapping/);
  });
});
