import { describe, expect, it } from "vitest";
import {
  groupGapMs,
  checkGroup,
  groupFundAmount,
  groupTotal,
  MAX_GROUP_PAYEES,
  nextGroupPayee,
  readInvoice,
  updatePayee,
} from "./group";
import { encodePayLink } from "./paylink";
import { groupPayoutQuote, ONE_CLICK_ASSETS } from "./oneclick";
import { applyEvent, createTransfer, IN_TERMINAL, retryTransfer, STEP_LABELS } from "./machine";
import type { TransferId } from "./bridge";

const A = "0x45871699c502aAcde4B3F83B51023c364cB7B07F";
const B = "0x5b861dfc817daeb8322f67B70AA97C54CaDc8B74";
const E18 = 10n ** 18n;

describe("checkGroup", () => {
  it("checksums addresses and stores amounts as strings", () => {
    expect(checkGroup([{ to: A.toLowerCase(), amount: 3n }])).toEqual([
      { to: A, amount: "3", status: "pending" },
    ]);
  });
  it.each([
    [[], /at least one/],
    [
      Array.from({ length: MAX_GROUP_PAYEES + 1 }, (_, i) => ({
        to: `0x${String(i + 1).padStart(40, "0")}`,
        amount: 1n,
      })),
      /at most 5/,
    ],
    [[{ to: "0x1234", amount: 1n }], /not a BNB Chain address/],
    [[{ to: A.replace("aAcde", "aacde"), amount: 1n }], /typo/],
    [
      [
        { to: A, amount: 1n },
        { to: A.toLowerCase(), amount: 2n },
      ],
      /already in the list/,
    ],
    [[{ to: A, amount: 0n }], /enter an amount/],
    [[{ to: A, amount: 11n * E18 }], /too large/],
  ])("refuses %#", (payees, msg) => {
    expect(() => checkGroup(payees)).toThrow(msg);
  });
});

describe("group helpers", () => {
  it("adds a 3% margin, rounded up", () => {
    expect(groupFundAmount(10_000n)).toBe(10_300n);
    expect(groupFundAmount(1n)).toBe(2n);
  });
  it("finds the next unpaid person and totals the group", () => {
    const g = checkGroup([
      { to: A, amount: 3n * 10n ** 17n },
      { to: B, amount: 35n * 10n ** 16n },
    ]);
    expect(nextGroupPayee(g)).toBe(0);
    const paid = updatePayee(g, 0, { status: "paid" });
    expect(nextGroupPayee(paid)).toBe(1);
    expect(nextGroupPayee(updatePayee(paid, 1, { status: "paid" }))).toBe(-1);
    expect(groupTotal(g)).toBe(65n * 10n ** 16n);
    expect(g[0]?.status).toBe("pending");
  });
});

describe("invoices", () => {
  const MIN = 2n * 10n ** 16n;
  const link = (net: "mainnet" | "testnet", wei: bigint) =>
    `https://underpass.linoxbt.tech/app/pay#${encodePayLink({ network: net, to: B, wei })}`;

  it("reads a pasted pay link as its one-time address and exact BNB", () => {
    expect(readInvoice(link("mainnet", 20_225_000_000_000_000n), "mainnet", MIN)).toEqual({
      to: B,
      amount: 20_225_000_000_000_000n,
    });
  });

  it("leaves a plain address to the address check", () => {
    expect(readInvoice(A, "mainnet", MIN)).toBeNull();
  });

  it("refuses a link for the other network, a damaged one, or one below the pool's minimum", () => {
    expect(() => readInvoice(link("testnet", MIN), "mainnet", MIN)).toThrow(/for testnet/);
    expect(() =>
      readInvoice("https://x/app/pay#v=1&net=mainnet&to=0x12&wei=1", "mainnet", MIN),
    ).toThrow(/damaged/);
    expect(() => readInvoice(link("mainnet", MIN - 1n), "mainnet", MIN)).toThrow(/less than/);
  });

  it("marks invoices in the stored group, and skips past a skipped one", () => {
    const g = checkGroup([
      { to: A, amount: 1n, invoice: true },
      { to: B, amount: 2n },
    ]);
    expect(g[0]?.invoice).toBe(true);
    expect(g[1]).not.toHaveProperty("invoice");
    expect(nextGroupPayee(updatePayee(g, 0, { status: "skipped" }))).toBe(1);
  });
});

describe("groupPayoutQuote", () => {
  it("pays the exact amount from the private account, refunds there", () => {
    const q = groupPayoutQuote({
      dry: false,
      now: 0,
      amountOut: 3n * 10n ** 17n,
      token: "USDT",
      account: "0xabc",
      recipient: A,
    });
    expect(q).toMatchObject({
      swapType: "EXACT_OUTPUT",
      originAsset: ONE_CLICK_ASSETS.zec,
      depositType: "CONFIDENTIAL_INTENTS",
      destinationAsset: ONE_CLICK_ASSETS.usdtBsc,
      amount: "300000000000000000",
      refundTo: "0xabc",
      refundType: "CONFIDENTIAL_INTENTS",
      recipient: A,
      recipientType: "DESTINATION_CHAIN",
      confidentiality: "advanced",
    });
    expect(
      groupPayoutQuote({
        dry: true,
        now: 0,
        amountOut: 1n,
        token: "BNB",
        account: "0xabc",
        recipient: A,
      }).destinationAsset,
    ).toBe(ONE_CLICK_ASSETS.bnb);
  });
});

describe("group steps", () => {
  const id = "t-group" as TransferId;
  it("goes funding → swapping → paying_group → paid, and paid is final", () => {
    let t = createTransfer("in", "mainnet", id, 0, { group: checkGroup([{ to: A, amount: 1n }]) });
    t = applyEvent(t, "quote_accepted", 1);
    t = applyEvent(t, "zec_sent", 2);
    t = applyEvent(t, "group_funded", 3);
    expect(t.step).toBe("paying_group");
    t = applyEvent(t, "group_paid", 4);
    expect(t.step).toBe("paid");
    expect(IN_TERMINAL).toContain("paid");
    expect(STEP_LABELS.paying_group).toMatch(/Paying people/);
  });
  it("a retry from paying_group gives every person fresh attempts", () => {
    let t = createTransfer("in", "mainnet", id, 0, {
      group: updatePayee(checkGroup([{ to: A, amount: 1n }]), 0, { attempts: 3 }),
    });
    t = applyEvent(
      applyEvent(applyEvent(applyEvent(t, "quote_accepted", 1), "zec_sent", 2), "group_funded", 3),
      "fail",
      4,
      { error: "x" },
    );
    const r = retryTransfer(t, 5);
    expect(r.step).toBe("paying_group");
    expect(r.facts.group?.[0]?.attempts).toBeUndefined();
  });
});

describe("pocket steps", () => {
  it("goes funding → swapping → pocket → paid, and keeps a failed spend's held ZEC from a sweep", () => {
    const id = "p" as TransferId;
    let t = createTransfer("in", "mainnet", id, 0, { pocket: true, group: [] });
    t = applyEvent(applyEvent(t, "quote_accepted", 1), "zec_sent", 2);
    t = applyEvent(t, "pocket_funded", 3);
    expect(t.step).toBe("pocket");
    expect(STEP_LABELS.pocket).toMatch(/Pocket/);
    const failed = applyEvent(t, "fail", 4, { error: "x" });
    expect(retryTransfer(failed).step).toBe("pocket");
    t = applyEvent(t, "group_paid", 5);
    expect(t.step).toBe("paid");
    expect(IN_TERMINAL).toContain(t.step);
  });
});

describe("groupGapMs", () => {
  it("draws a gap between 10 and 90 minutes", () => {
    expect(groupGapMs(0)).toBe(10 * 60_000);
    expect(groupGapMs(0.5)).toBe(50 * 60_000);
    expect(groupGapMs(0.999999)).toBeLessThan(90 * 60_000);
    expect(() => groupGapMs(1)).toThrow(RangeError);
    expect(() => groupGapMs(Number.NaN)).toThrow(RangeError);
  });
});
