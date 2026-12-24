import { createTransfer, type TransferId } from "@underpass/core";
import { describe, expect, it } from "vitest";
import { evidenceMarkdown, evidenceRows } from "./evidence";

const H = (c: string) => `0x${c.repeat(64)}`;
const NOW = Date.parse("2026-12-18T16:00:00Z");

describe("evidenceRows", () => {
  it("shows the confidentiality 1Click reports once it has", () => {
    const t = createTransfer("out", "mainnet", "c" as TransferId, 0, {
      oneClickDepositAddress: "0xdep",
      swapConfidentiality: "advanced",
    });
    expect(evidenceRows(t).map((r) => r.step)).toContain(
      "1Click swap (1Click reports confidentiality: advanced)",
    );
  });

  it("lists a finished bridge out in order, with explorer links", () => {
    const t = {
      ...createTransfer("out", "mainnet", "t1" as TransferId, NOW, {
        amountIn: "20000000000000000",
        depositTx: H("a"),
        withdrawTx: H("b"),
        oneTimeBscAddress: "0x00000000000000000000000000000000000FE11a",
        forwardTx: H("c"),
        oneClickDepositAddress: "0x00000000000000000000000000000000000De905",
        zcashTx: "d".repeat(64),
        zcashRecipient: "u1secret",
        holdAccount: "hold.near",
      }),
      step: "delivered" as const,
    };
    const rows = evidenceRows(t);
    expect(rows.map((r) => r.step)).toEqual([
      "Pool deposit",
      "Relayed withdrawal",
      "Forward to 1Click",
      "1Click swap (confidential)",
      "Shielded ZEC payout",
    ]);
    expect(rows[0]?.url).toContain(`/tx/${H("a")}`);
    expect(rows[3]?.url).toBe(
      "https://explorer.near-intents.org/transactions/0x00000000000000000000000000000000000De905",
    );
    expect(rows[4]?.url).toContain(`/transactions/${"d".repeat(64)}`);
  });

  it("never includes the Zcash recipient or the private NEAR account", () => {
    const t = createTransfer("out", "mainnet", "t2" as TransferId, NOW, {
      depositTx: H("a"),
      zcashRecipient: "u1secret",
      holdAccount: "hold.near",
    });
    const md = evidenceMarkdown(t);
    expect(md).not.toContain("u1secret");
    expect(md).not.toContain("hold.near");
  });

  it("shows the one-time address only until the forward is sent", () => {
    const t = createTransfer("out", "mainnet", "t3" as TransferId, NOW, {
      withdrawTx: H("b"),
      oneTimeBscAddress: "0x00000000000000000000000000000000000FE11a",
    });
    expect(evidenceRows(t).map((r) => r.step)).toContain("One-time address");
  });

  it("lists a bridge in from the ZEC payment to the pool deposit", () => {
    const t = createTransfer("in", "mainnet", "t4" as TransferId, NOW, {
      zcashTx: "e".repeat(64),
      oneClickDepositAddress: "t1abc",
      depositTx: H("f"),
    });
    expect(evidenceRows(t).map((r) => [r.step, r.chain])).toEqual([
      ["Shielded ZEC payment", "Zcash"],
      ["1Click swap (confidential)", "NEAR Intents"],
      ["Pool deposit", "BNB Chain"],
    ]);
  });

  it("lists the swap that sends an emptied Pocket's leftover back to Zcash", () => {
    const t = createTransfer("in", "mainnet", "t6" as TransferId, NOW, {
      zcashTx: "e".repeat(64),
      oneClickDepositAddress: "t1abc",
      pocket: true,
      groupRest: { amount: "6602", depositAddress: "t1rest", status: "paid" },
    });
    const row = evidenceRows(t).find((r) => r.step === "Leftover back to Zcash");
    expect(row?.url).toBe("https://explorer.near-intents.org/transactions/t1rest");
  });
});

describe("evidenceMarkdown", () => {
  it("renders a table with linked references", () => {
    const t = createTransfer("out", "mainnet", "t5" as TransferId, NOW, {
      amountIn: "20000000000000000",
      depositTx: H("a"),
    });
    const md = evidenceMarkdown(t);
    expect(md).toContain("| Step | Chain | Hash or address |");
    expect(md).toContain(`| Pool deposit | BNB Chain | [${H("a")}](`);
    expect(md).toContain("0.02 BNB");
  });
});

describe("USDT exits", () => {
  it("names the token on the exit row", () => {
    const t = {
      ...createTransfer("in", "mainnet", "t1" as TransferId, NOW, {
        exitTx: H("ab"),
        exitToken: "USDT",
      }),
      step: "withdrawn" as const,
    };
    expect(evidenceRows(t).map((r) => r.step)).toContain("Withdrawal (as USDT)");
  });
});
