import { describe, expect, it } from "vitest";
import { cleanAmountInput } from "./format";

describe("cleanAmountInput", () => {
  it.each([
    ["1.5", "1.5"],
    ["1,5", "1.5"],
    ["0,05", "0.05"],
    ["1,", "1."],
    [",5", ".5"],
    ["1,000.5", "1000.5"],
    ["1.000,5", "1000.5"],
    ["1.234.567", "1234567"],
    ["1,234,567", "1234567"],
    ["12 BNB", "12"],
    ["", ""],
  ])("%j becomes %j", (raw, out) => {
    expect(cleanAmountInput(raw)).toBe(out);
  });
});
