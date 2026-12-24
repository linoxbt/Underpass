import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  FILL,
  PAID_BY,
  PAYOUTS,
  RELAYER,
  SIGNED_IN,
  isAddress,
  judgeGuess,
  readPayouts,
  readZcashInputs,
  type Receipt,
} from "./replay";

type Payout = { hash: string; time: string; to: string; amount: string };
const record = JSON.parse(
  readFileSync(
    new URL("../../../../evidence/chain/pay-people/payouts.json", import.meta.url),
    "utf8",
  ),
) as {
  fill: { txid: string; time: string };
  paidBy: string;
  relayer: string;
  browser: string;
  payouts: Payout[];
};

const pad = (a: string) => `0x${"0".repeat(24)}${a.slice(2)}`;
const receipts: Receipt[] = PAYOUTS.map((p) => ({
  from: RELAYER,
  to: PAID_BY,
  logs: [{ address: "0x55d3", topics: ["0xddf2", pad(PAID_BY), pad(p.to)], data: "0x01" }],
}));

describe("the replay", () => {
  it("matches the recorded payment exactly", () => {
    expect(FILL.txid).toBe(record.fill.txid);
    expect(FILL.time).toBe(record.fill.time);
    expect(PAID_BY).toBe(record.paidBy);
    expect(RELAYER).toBe(record.relayer);
    expect(record.browser.toLowerCase()).toContain(SIGNED_IN);
    expect(PAYOUTS.map((p) => [p.hash, p.time, p.to, `${p.usdt} USDT`])).toEqual(
      record.payouts.map((p) => [p.hash, p.time, p.to, p.amount]),
    );
  });

  it("finds the contract, the relayer and a payee, and says which they are", () => {
    expect(judgeGuess(PAID_BY, receipts)).toEqual({ found: 3, role: "contract" });
    expect(judgeGuess(RELAYER.toUpperCase().replace("0X", "0x"), receipts)).toEqual({
      found: 3,
      role: "relayer",
    });
    expect(judgeGuess(PAYOUTS[1].to, receipts)).toEqual({ found: 1, role: "payee" });
  });

  it("does not find the wallet that was signed in", () => {
    expect(judgeGuess(SIGNED_IN, receipts)).toEqual({ found: 0 });
  });

  it("looks inside event data too", () => {
    const [first] = receipts;
    const hidden = {
      ...first!,
      logs: [{ address: "0x1", topics: [], data: `0xaa${SIGNED_IN.slice(2)}bb` }],
    };
    expect(judgeGuess(SIGNED_IN, [hidden])).toEqual({ found: 1, role: "other" });
  });

  it("asks only for the three public payouts, and fails loudly without them", async () => {
    const asked: string[] = [];
    const ok = ((_: string, init: { body: string }) => {
      asked.push(init.body);
      return Promise.resolve(new Response(JSON.stringify({ result: receipts[0] })));
    }) as unknown as typeof fetch;
    expect(await readPayouts(ok)).toHaveLength(3);
    PAYOUTS.forEach((p, i) => expect(asked[i]).toContain(p.hash));
    const none = (() =>
      Promise.resolve(new Response(JSON.stringify({ result: null })))) as unknown as typeof fetch;
    await expect(readPayouts(none)).rejects.toThrow("Try again");
  });

  it("reads the Zcash payment's transparent inputs, and never guesses them", async () => {
    const reply = (body: unknown) =>
      (() => Promise.resolve(new Response(JSON.stringify(body)))) as unknown as typeof fetch;
    expect(
      await readZcashInputs(reply({ data: { [FILL.txid]: { transaction: { input_count: 0 } } } })),
    ).toBe(0);
    await expect(readZcashInputs(reply({ data: null }))).rejects.toThrow("Blockchair");
  });

  it("accepts only a BNB Chain address as a guess", () => {
    expect(isAddress(SIGNED_IN)).toBe(true);
    expect(isAddress("0x123")).toBe(false);
    expect(isAddress("u1abc")).toBe(false);
  });
});
