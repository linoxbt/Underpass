import { describe, expect, it } from "vitest";
import { newTransferId } from "./bridge";
import { createTransfer, type Transfer } from "./machine";
import { privacyReceipt } from "./receipt";

const make = (direction: "in" | "out", facts: Transfer["facts"], step?: string): Transfer => {
  const t = createTransfer(direction, "mainnet", newTransferId(), 0, {});
  return { ...t, facts, ...(step ? { step } : {}) } as Transfer;
};

describe("privacyReceipt", () => {
  it("lists only what has happened", () => {
    expect(privacyReceipt(make("out", {})).rows).toEqual([]);
    expect(privacyReceipt(make("out", {})).summary).toBe("Nothing public yet.");
    const r = privacyReceipt(make("out", { depositTx: "0x1" }));
    expect(r.rows.map((x) => x.event)).toEqual(["Your deposit"]);
  });

  it("names the crowd a bridge out hid in", () => {
    const r = privacyReceipt(
      make("out", {
        depositTx: "0x1",
        withdrawTx: "0x2",
        forwardTx: "0x3",
        zcashTx: "z",
        laterDepositsAtSpend: 9,
      }),
    );
    expect(r.rows.find((x) => x.event === "Relayed withdrawal")?.pairsWith).toBe(
      "any of 9 later deposits",
    );
    expect(r.rows.at(-1)?.pairsWith).toBe("the swap, by timing");
    expect(r.weak).toBe(false);
    expect(r.summary).toBe("Nothing links your BSC and Zcash wallets.");
  });

  it("widens the payout's pairing when the hold ran", () => {
    const r = privacyReceipt(make("out", { holdAccount: "0xa", holdAmount: "1", zcashTx: "z" }));
    expect(r.rows.map((x) => x.event)).toEqual(["Private hold", "ZEC payout"]);
    expect(r.rows[1]?.pairsWith).toMatch(/2–12 h/);
  });

  it("flags an early exit from a small crowd", () => {
    const r = privacyReceipt(
      make("in", { depositTx: "0x1", exitTx: "0x2", laterDepositsAtSpend: 2 }),
    );
    expect(r.weak).toBe(true);
    expect(r.rows.find((x) => x.event === "Private exit")?.weak).toBe(true);
    expect(r.summary).toMatch(/2 later deposits/);
  });

  it("says a ragequit is public", () => {
    const r = privacyReceipt(make("in", { depositTx: "0x1", ragequitTx: "0x9" }));
    expect(r.weak).toBe(true);
    expect(r.summary).toMatch(/ragequit is public/);
  });

  it("doesn't claim a bridge-in payment before it is made", () => {
    expect(privacyReceipt(make("in", { oneClickDepositAddress: "d" }, "funding")).rows).toEqual([]);
    expect(
      privacyReceipt(make("in", { oneClickDepositAddress: "d" }, "swapping")).rows[0]?.event,
    ).toBe("ZEC payment");
  });
});
