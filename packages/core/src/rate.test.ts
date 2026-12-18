import { describe, expect, it } from "vitest";
import { acceptedFloor, minOutAt, rateFloor } from "./rate";

const BNB = 10n ** 18n;

describe("rate floor", () => {
  it("is the estimate's rate less 10%", () => {
    // 0.5 BNB estimated at 1.2 ZEC: 2.4 ZEC per BNB, floor 2.16 ZEC per BNB.
    const floor = rateFloor(120_000_000n, BNB / 2n);
    expect(floor).toBe(216_000_000n);
    expect(minOutAt(BNB / 2n, floor ?? 0n)).toBe(108_000_000n);
  });

  it("scales to a different amount in", () => {
    const floor = rateFloor(120_000_000n, BNB / 2n) ?? 0n;
    // A little less BNB reaches 1Click after the real relayer fee and gas.
    expect(minOutAt((BNB * 49n) / 100n, floor)).toBe(105_840_000n);
  });

  it("refuses estimates that define no rate", () => {
    expect(rateFloor(0n, BNB)).toBeUndefined();
    expect(rateFloor(1n, 0n)).toBeUndefined();
    expect(rateFloor(1n, BNB, 10_000n)).toBeUndefined();
    expect(minOutAt(0n, 5n)).toBe(0n);
  });

  it("puts an accepted quote's floor just under it", () => {
    const floor = acceptedFloor(100_000_000n, BNB) ?? 0n;
    expect(minOutAt(BNB, floor)).toBe(98_000_000n);
  });
});
