import { describe, expect, it } from "vitest";
import {
  checkGroup,
  GROUP_GAP,
  GROUP_SPREAD_MARGIN_BPS,
  groupFundAmount,
  groupSpreadRange,
  groupTotal,
  MAX_GROUP_PAYEES,
  nextGroupPayee,
  parsePayList,
  pickGroupGap,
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
      /at most 20/,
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

describe("per-token limits", () => {
  it("lets a salary through in USDT and still stops a typo", () => {
    const pay = (amount: bigint, token?: "BNB" | "USDT") => () =>
      checkGroup([{ to: A, amount }], token);
    expect(pay(2_500n * E18, "USDT")).not.toThrow();
    expect(pay(5_001n * E18, "USDT")).toThrow(/too large/);
    expect(pay(11n * E18, "BNB")).toThrow(/too large/);
  });
});

describe("spread-out payments", () => {
  it("draws each gap between 5 and 30 minutes", () => {
    expect(pickGroupGap(1_000, 0)).toBe(1_000 + GROUP_GAP.minMs);
    expect(pickGroupGap(1_000, 0.999_999)).toBeLessThan(1_000 + GROUP_GAP.maxMs);
    expect(() => pickGroupGap(0, 1)).toThrow(RangeError);
    expect(groupSpreadRange(3)).toEqual({ minMs: 15 * 60_000, maxMs: 90 * 60_000 });
  });
});

describe("parsePayList", () => {
  it("reads addresses and amounts split by commas, tabs, semicolons or spaces", () => {
    const text = `${A},25\r\n${B}\t0.5 USDT\n\n ${A} ; 3 bnb\n${B} .25`;
    expect(parsePayList(text)).toEqual([
      { to: A, amount: "25" },
      { to: B, amount: "0.5" },
      { to: A, amount: "3" },
      { to: B, amount: ".25" },
    ]);
  });
  it("asks about an amount it can't read instead of guessing", () => {
    for (const amount of ["1,000", "1.000,50", "ten", "1e3", "-5", "$25"]) {
      const [row] = parsePayList(`${A}, ${amount}`);
      expect(row?.amount).toBe("");
      expect(row?.bad).toMatch(/plain amount/);
    }
  });
  it("keeps an address with no amount, so the form can ask for one", () => {
    expect(parsePayList(A)).toEqual([{ to: A, amount: "" }]);
  });
});

describe("group helpers", () => {
  it("adds a 3% margin, or 5% when spread out, rounded up", () => {
    expect(groupFundAmount(10_000n)).toBe(10_300n);
    expect(groupFundAmount(10_000n, GROUP_SPREAD_MARGIN_BPS)).toBe(10_500n);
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
