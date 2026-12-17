import { describe, expect, it } from "vitest";
import { bps, formatAmount, parseAmount, zatsToZecString } from "./amounts";

describe("amounts", () => {
  it("parses plain decimals and rejects anything else", () => {
    expect(parseAmount("0.02", 18)).toBe(20_000_000_000_000_000n);
    expect(parseAmount(" 1 ", 8)).toBe(100_000_000n);
    for (const bad of ["", "-1", "1e3", "01", ".5", "1.", "0.123456789"]) {
      expect(parseAmount(bad, 8)).toBeNull();
    }
  });

  it("formats without rounding up", () => {
    expect(formatAmount(1_999_999_999_999_999_999n, 18, 4)).toBe("1.9999");
    expect(formatAmount(20_000_000_000_000_000n, 18)).toBe("0.02");
    expect(formatAmount(0n, 18)).toBe("0");
  });

  it("gives ZEC to the adapter with at most 8 places", () => {
    expect(zatsToZecString(6_484_884n)).toBe("0.06484884");
    expect(zatsToZecString(100_000_000n)).toBe("1");
  });

  it("applies basis points rounding down", () => {
    expect(bps(1000n, 25)).toBe(2n);
    expect(bps(10n ** 18n, 10)).toBe(10n ** 15n);
  });
});
