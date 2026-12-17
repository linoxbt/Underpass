import { describe, expect, it } from "vitest";
import { aspLabelStatusUrl } from "./endpoints";

const ASP = "https://asp.example";

describe("aspLabelStatusUrl", () => {
  it("uses the decimal form of the label", () => {
    expect(aspLabelStatusUrl(0xffn, ASP)).toBe(`${ASP}/labels/255/status`);
  });

  it("handles labels larger than 2^53", () => {
    const label = 2n ** 200n + 7n;
    expect(aspLabelStatusUrl(label, ASP)).toBe(`${ASP}/labels/${label.toString()}/status`);
  });

  it("trims a trailing slash", () => {
    expect(aspLabelStatusUrl(1n, `${ASP}/`)).toBe(`${ASP}/labels/1/status`);
  });

  it("rejects negative labels", () => {
    expect(() => aspLabelStatusUrl(-1n, ASP)).toThrow(RangeError);
  });
});
