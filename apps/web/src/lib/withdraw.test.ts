import { FeeCommitmentExpired } from "@0xbow/privacy-pools-v2-sdk";
import { parseRelayerFeeQuote, RelayerQuoteError } from "@underpass/core";
import { beforeEach, describe, expect, it, vi } from "vitest";

const NATIVE = "0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE";
const ME = "0x000000000000000000000000000000000000dEaD";
const NOTE = 20_000_000_000_000_000n;
const GAS = 61_000_000_000_000n; // 1.22M gas at 0.05 gwei, as quoted live on Dec 18
const fee = (amount: bigint) => GAS + amount / 1000n; // + 10 bps

vi.mock("./network", () => ({
  network: { privacyPools: { nativeAsset: NATIVE }, unavailable: {} },
}));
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
vi.mock("./relayer", () => ({ estimateRelayerFee }));

const { failedBeforeRelay, prepareRelayedWithdraw, stillRelayable } = await import("./withdraw");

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
