import { describe, expect, it } from "vitest";
import { ASP_URL, aspLabelStatusUrl } from "./endpoints";

describe("aspLabelStatusUrl", () => {
  it("uses the decimal form of the label", () => {
    expect(aspLabelStatusUrl(0xffn)).toBe(`${ASP_URL}/labels/255/status`);
  });

  it("handles labels larger than 2^53", () => {
    const label = 2n ** 200n + 7n;
    expect(aspLabelStatusUrl(label)).toContain(`/labels/${label.toString()}/status`);
  });

  it("trims a trailing slash on a custom ASP url", () => {
    expect(aspLabelStatusUrl(1n, "https://asp.example/")).toBe(
      "https://asp.example/labels/1/status",
    );
  });

  it("rejects negative labels", () => {
    expect(() => aspLabelStatusUrl(-1n)).toThrow(RangeError);
  });
});
