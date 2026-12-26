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

  it("unpairs a held bridge in's payment from its BNB arrival", () => {
    const r = privacyReceipt(
      make("in", {
        zcashTx: "z",
        holdAccount: "0xabc",
        payoutAt: 5,
        payoutIntentHash: "h",
        depositTx: "0x1",
      }),
    );
    expect(r.rows.map((x) => [x.event, x.pairsWith])).toEqual([
      ["ZEC payment", "nothing public (held privately)"],
      ["Private hold", "nothing public"],
      ["BNB arrival", "any ZEC swap in the 2–12 h window"],
      ["Pool deposit", "the arrival (same address)"],
    ]);
  });

  it("says when the user chose speed over the gate", () => {
    const r = privacyReceipt(
      make("out", {
        depositTx: "0x1",
        withdrawTx: "0x2",
        fastMode: true,
        laterDepositsAtSpend: 1,
        ageAtSpendSeconds: 3 * 3600,
      }),
    );
    expect(r.weak).toBe(true);
    expect(r.summary).toBe(
      "You chose speed: spent after 1 later deposit and 3 h, under the gate's 5 deposits and 24 h. A small crowd to hide in.",
    );
  });

  it("names the standard wait and how much larger the full crowd is", () => {
    const facts = {
      depositTx: "0x1",
      withdrawTx: "0x2",
      standardWait: true,
      laterDepositsAtSpend: 1,
      ageAtSpendSeconds: 9 * 3600,
    };
    const r = privacyReceipt(make("out", facts));
    expect(r.rows.map((x) => x.pairsWith)).toContain("any of 1 later deposit");
    expect(r.summary).toBe(
      "Nothing links your BSC and Zcash wallets on-chain. Standard wait: spent after 1 later deposit and 9 h. Full waits for 5 and 24 h, a larger crowd.",
    );
    // Below its own rule it is weak, and so is the same spend under the full rule.
    expect(privacyReceipt(make("out", { ...facts, laterDepositsAtSpend: 0 })).weak).toBe(true);
    expect(privacyReceipt(make("out", { ...facts, standardWait: false })).weak).toBe(true);
  });

  it("lists a stopped bridge out's withdrawal to the user's own wallet", () => {
    const r = privacyReceipt(
      make(
        "out",
        {
          depositTx: "0x1",
          exitTx: "0x2",
          noteValue: "20000000000000000",
          laterDepositsAtSpend: 6,
        },
        "withdrawn",
      ),
    );
    expect(r.rows.map((x) => x.event)).toEqual(["Your deposit", "Withdrawal to your wallet"]);
    expect(r.rows[1]?.pairsWith).toBe("any of 6 later deposits");
    expect(r.weak).toBe(false);
    expect(r.summary).toBe("Nothing links your deposit to the wallet you withdrew to.");

    const early = privacyReceipt(
      make("out", { depositTx: "0x1", exitTx: "0x2", laterDepositsAtSpend: 1 }, "withdrawn"),
    );
    expect(early.weak).toBe(true);
    expect(early.rows[1]?.weak).toBe(true);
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
    expect(r.rows.find((x) => x.event === "Withdrawal")?.weak).toBe(true);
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

  it("flags a spend under the gate's age even with enough later deposits", () => {
    const r = privacyReceipt(
      make("out", { withdrawTx: "0x2", laterDepositsAtSpend: 9, ageAtSpendSeconds: 3 * 3600 }),
    );
    expect(r.weak).toBe(true);
    expect(r.rows[0]?.weak).toBe(true);
    expect(r.summary).toMatch(/3 h after the deposit/);
  });

  it("says a recovery to another address is public", () => {
    const r = privacyReceipt(make("out", { depositTx: "0x1", sweepTx: "0x5" }));
    expect(r.weak).toBe(true);
    expect(r.summary).toMatch(/recovery is public/);
  });

  it("warns that an unusual amount can pair the deposit with the withdrawal", () => {
    const odd = { depositTx: "0x1", withdrawTx: "0x2", laterDepositsAtSpend: 9 };
    const r = privacyReceipt(make("out", { ...odd, noteValue: "23456000000000000" }));
    expect(r.weak).toBe(true);
    expect(r.summary).toMatch(/amount is unusual/);
    const round = privacyReceipt(make("out", { ...odd, noteValue: "50000000000000000" }));
    expect(round.weak).toBe(false);
  });

  it("pairs a bridge-in payment with the BNB arrival by amount and time", () => {
    const r = privacyReceipt(
      make("in", { oneClickDepositAddress: "d", depositTx: "0x1" }, "awaiting_asp"),
    );
    expect(r.rows[0]?.pairsWith).toMatch(/amount and time/);
  });
});
