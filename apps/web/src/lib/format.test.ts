import { describe, expect, it } from "vitest";
import { between, cleanAmountInput } from "./format";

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

describe("between", () => {
  it("shares a unit when both ends have it", () => {
    expect(between(3_600, 12 * 3_600)).toBe("1–12 h");
    expect(between(5 * 60, 30 * 60, " to ")).toBe("5 to 30 min");
  });
  it("names both units when they differ", () => {
    expect(between(30 * 60, 4 * 3_600)).toBe("30 min–4 h");
  });
});
