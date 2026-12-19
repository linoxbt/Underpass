import { describe, expect, it } from "vitest";
import { plainError } from "./errors";

describe("plainError", () => {
  it("keeps Underpass's own short messages", () => {
    expect(plainError(new Error("Connect NoirWallet first. Nothing was sent."))).toEqual({
      text: "Connect NoirWallet first. Nothing was sent.",
      detail: null,
    });
  });

  it("turns a viem dump into one sentence and keeps the dump as detail", () => {
    const raw =
      "The total cost (gas * gas fee + value) of executing this transaction exceeds the balance of the account.\n\nThis error could arise when the account does not have enough funds to:\n - pay for the total gas fee,\n\nDetails: insufficient funds for gas * price + value\nVersion: viem@2.21.0";
    const p = plainError(new Error(raw));
    expect(p.text).toBe("Not enough BNB for the amount and gas.");
    expect(p.detail).toBe(raw);
  });

  it("recognises a wallet decline, a timeout and an unreachable RPC", () => {
    expect(plainError(new Error("User rejected the request.")).text).toMatch(/declined/);
    expect(plainError(new Error("The request took too long to respond.")).text).toMatch(
      /didn't answer in time/,
    );
    expect(plainError(new TypeError("Failed to fetch")).text).toMatch(/Couldn't reach/);
  });

  it("cuts an unknown long message at a word and keeps the rest", () => {
    const raw = `${"word ".repeat(60)}end`;
    const p = plainError(new Error(raw));
    expect(p.text.endsWith("…")).toBe(true);
    expect(p.text.length).toBeLessThanOrEqual(161);
    expect(p.detail).toBe(raw);
  });
});
