import {
  createTransfer,
  type Direction,
  type Transfer,
  type TransferFacts,
  type TransferId,
} from "@underpass/core";
import { describe, expect, it } from "vitest";
import { holdings } from "./holdings";

let n = 0;
const at = (dir: Direction, step: Transfer["step"], facts: TransferFacts = {}): Transfer => ({
  ...(createTransfer(dir, "mainnet", `t${String(++n)}` as TransferId, 0, facts) as Transfer),
  ...({ step } as object),
});

describe("holdings", () => {
  it("is empty with no transfers", () => {
    expect(holdings([])).toEqual({
      toZcash: { bnb: 0n, usdt: 0n, count: 0 },
      toPool: { bnb: 0n, count: 0 },
      pool: { bnb: 0n, count: 0 },
      pockets: 0,
    });
  });

  it("counts Keep transfers from the deposit until they are delivered", () => {
    const h = holdings([
      at("out", "draft", { amountIn: "5" }),
      at("out", "gated", { amountIn: "20" }),
      at("out", "swapping", { amountIn: "7", payToken: "USDT" }),
      at("out", "delivered", { amountIn: "100" }),
    ]);
    expect(h.toZcash).toEqual({ bnb: 20n, usdt: 7n, count: 2 });
  });

  it("counts a split once, even when one of its parts needs the user", () => {
    const parent = at("out", "split", { amountIn: "30", splitParts: 3 });
    const part = at("out", "failed", { amountIn: "10", splitOf: parent.id, splitIndex: 1 });
    expect(holdings([parent, part]).toZcash).toEqual({ bnb: 30n, usdt: 0n, count: 1 });
  });

  it("tells BNB on its way to the pool from BNB there to withdraw", () => {
    const h = holdings([
      at("in", "funding", { noteValue: "1" }),
      at("in", "awaiting_asp", { noteValue: "2" }),
      at("in", "in_pool", { noteValue: "4" }),
      at("in", "exiting", { noteValue: "8" }),
      at("in", "exiting", { noteValue: "16", exitTx: "0x1" }),
      at("in", "withdrawn", { noteValue: "32" }),
    ]);
    expect(h.toPool).toEqual({ bnb: 2n, count: 1 });
    expect(h.pool).toEqual({ bnb: 12n, count: 2 });
  });

  it("counts open Pockets and leaves out money paid to other people", () => {
    const h = holdings([
      at("in", "pocket", { pocket: true }),
      at("in", "swept", { pocket: true }),
      at("in", "swapping", { group: [], noteValue: "9" }),
    ]);
    expect(h.pockets).toBe(1);
    expect(h.toPool.count).toBe(0);
  });
});
