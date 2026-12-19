import type { PendingNote, PreparedTransaction } from "@0xbow/privacy-pools-v2-sdk";
import { describe, expect, it, vi } from "vitest";

vi.mock("./flows/common", () => ({ publicClient: {} }));
vi.mock("./network", () => ({
  network: {
    privacyPools: {
      usdt: "0x55d398326f99059fF775485246999027B3197955",
      ppUsdt: "0x6C17bE9c864254CA4b2d36223f31AdE94B4d64c2",
    },
    unavailable: {},
  },
}));
vi.mock("./pools", () => ({ ensureKeystore: vi.fn() }));
vi.mock("./relayer", () => ({ loadRelayer: vi.fn() }));

const { checkUsdtDeposit, usdtTransfer } = await import("./yield");

const ROUTER = "0x9929Ad2Edc2E0B5D59C3f5b2910812D0c8b84E16" as const;
const USDT = "0x55d398326f99059fF775485246999027B3197955" as const;
const BUDGET = 20n * 10n ** 18n;
const SHARES = 19_875_700_000_000_000_000n;

const note = (over: Record<string, unknown> = {}): PendingNote =>
  ({
    noteAddressHash: "0xaa",
    commitment: "0xC0FFEE",
    value: `0x${SHARES.toString(16)}`,
    tokenId: "0x6C17bE9c864254CA4b2d36223f31AdE94B4d64c2",
    label: "0x1abe1",
    status: "PENDING",
    ownerAddress: "0x2222222222222222222222222222222222222222",
    noteSecret: "0x5ec",
    isOwned: true,
    depositSecret: "0xd5",
    ...over,
  }) as PendingNote;

const tx = (to: string, value: `0x${string}` = "0x0"): PreparedTransaction =>
  ({ to, data: "0xdead", value }) as PreparedTransaction;

const prepared = (over: Record<string, unknown> = {}) => ({
  depositTx: tx(ROUTER),
  approvalTxs: [tx(USDT)],
  pendingNote: note(),
  sharesValue: SHARES,
  maxUnderlyingIn: BUDGET - 1n,
  ...over,
});

const expected = { router: ROUTER, usdt: USDT, budget: BUDGET };

describe("checkUsdtDeposit", () => {
  it("accepts a deposit to the router within budget", () => {
    expect(() => checkUsdtDeposit(prepared(), expected)).not.toThrow();
  });

  it("refuses a deposit not addressed to the pinned router", () => {
    const p = prepared({ depositTx: tx("0x1111111111111111111111111111111111111111") });
    expect(() => checkUsdtDeposit(p, expected)).toThrow(/router/);
  });

  it("refuses a deposit that sends BNB", () => {
    expect(() => checkUsdtDeposit(prepared({ depositTx: tx(ROUTER, "0x1") }), expected)).toThrow(
      /shouldn't send BNB/,
    );
  });

  it("refuses a deposit that may take more USDT than entered", () => {
    expect(() => checkUsdtDeposit(prepared({ maxUnderlyingIn: BUDGET + 1n }), expected)).toThrow(
      /more USDT/,
    );
  });

  it("refuses an approval to anything but USDT", () => {
    const p = prepared({ approvalTxs: [tx("0x3333333333333333333333333333333333333333")] });
    expect(() => checkUsdtDeposit(p, expected)).toThrow(/USDT approval/);
    expect(() => checkUsdtDeposit(prepared({ approvalTxs: [tx(USDT, "0x1")] }), expected)).toThrow(
      /USDT approval/,
    );
  });

  it("refuses a note that isn't ours or doesn't match the shares", () => {
    expect(() =>
      checkUsdtDeposit(prepared({ pendingNote: note({ isOwned: false }) }), expected),
    ).toThrow(/doesn't match/);
    expect(() => checkUsdtDeposit(prepared({ sharesValue: SHARES + 1n }), expected)).toThrow(
      /doesn't match/,
    );
  });

  it("refuses a note without a deposit secret", () => {
    const p = prepared({ pendingNote: note({ depositSecret: undefined }) });
    expect(() => checkUsdtDeposit(p, expected)).toThrow(/ragequit/);
  });
});

describe("usdtTransfer", () => {
  it("encodes an ERC-20 transfer to the USDT token", () => {
    const call = usdtTransfer("0x4444444444444444444444444444444444444444", 5n);
    expect(call.token).toBe(USDT);
    expect(call.data.startsWith("0xa9059cbb")).toBe(true);
    expect(call.data).toContain("4444444444444444444444444444444444444444");
  });
});
