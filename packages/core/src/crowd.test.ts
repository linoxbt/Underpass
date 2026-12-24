import { describe, expect, it } from "vitest";
import {
  commonestSize,
  crowdFor,
  parsePoolSizes,
  poolSizes,
  SIZE_MAX_DEPOSITS,
  waitFor,
} from "./crowd";
import { depositRatePerDay, estimateGateWait, evaluateGate, laterDepositTimes } from "./gate";

const BNB = "0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE";
const DAY = 86_400;
const NOW = 1_800_000_000;
const bnb = (hundredths: number) => BigInt(hundredths) * 10n ** 16n;
const dep = (hundredths: number, daysAgo: number, exited = false) => ({
  asset: BNB,
  timestamp: NOW - daysAgo * DAY,
  value: bnb(hundredths),
  ...(exited ? { exited } : {}),
});

// 21 deposits of 0.02 and 6 of 0.1 in the month, 4 older ones, 3 of them taken back.
const POOL = [
  ...Array.from({ length: 21 }, (_, i) => dep(2, 1 + i)),
  ...Array.from({ length: 6 }, (_, i) => dep(10, 2 + i)),
  dep(2, 40),
  dep(2, 41, true),
  dep(10, 42, true),
  dep(10, 43, true),
];

describe("poolSizes", () => {
  const sizes = poolSizes(POOL, BNB.toLowerCase(), NOW);

  it("counts deposits by size, over the month and still open", () => {
    expect(sizes.month).toEqual([
      [bnb(2).toString(), 21],
      [bnb(10).toString(), 6],
    ]);
    expect(sizes.open).toEqual([
      [bnb(2).toString(), 22],
      [bnb(10).toString(), 6],
    ]);
  });

  it("gives the crowd for an amount: the same size, and those large enough", () => {
    expect(crowdFor(sizes, bnb(2))).toEqual({ same: 22, enough: 28 });
    expect(crowdFor(sizes, bnb(10))).toEqual({ same: 6, enough: 6 });
    expect(crowdFor(sizes, bnb(5))).toEqual({ same: 0, enough: 6 });
    expect(crowdFor(sizes, bnb(100))).toEqual({ same: 0, enough: 0 });
  });

  it("makes a larger amount wait for deposits at least as large", () => {
    // 27 a month reach five in 5.6 days; 6 a month take 25 days; nothing that large has no estimate.
    expect(waitFor(sizes, bnb(2))).toBe(Math.ceil((5 / (27 / 30)) * DAY));
    expect(waitFor(sizes, bnb(10))).toBe(25 * DAY);
    expect(waitFor(sizes, bnb(100))).toBeNull();
  });

  it("agrees with the rule the withdrawal itself follows", () => {
    for (const v of [2, 5, 10]) {
      const rate = depositRatePerDay(POOL, BNB, NOW, 30, bnb(v));
      expect(waitFor(sizes, bnb(v))).toBe(estimateGateWait(evaluateGate(NOW, 0, NOW), rate));
    }
  });

  it("suggests the size most open deposits share", () => {
    expect(commonestSize(sizes, [bnb(2), bnb(5), bnb(10)])).toBe(bnb(2));
    expect(commonestSize(sizes, [bnb(50)])).toBeNull();
  });

  it("keeps the newest deposits when there are too many", () => {
    const many = Array.from({ length: SIZE_MAX_DEPOSITS + 5 }, (_, i) => dep(2, 1 + i / 1000));
    expect(crowdFor(poolSizes(many, BNB, NOW), bnb(2)).same).toBe(SIZE_MAX_DEPOSITS);
  });
});

describe("deposits taken back in public", () => {
  it("never count towards a crowd", () => {
    const after = [dep(2, 3), dep(2, 2, true), dep(2, 1)];
    expect(laterDepositTimes(after, BNB, NOW - 5 * DAY)).toEqual([NOW - 3 * DAY, NOW - DAY]);
  });
});

describe("parsePoolSizes", () => {
  it("reads what the server sends and refuses anything else", () => {
    const sizes = poolSizes(POOL, BNB, NOW);
    expect(parsePoolSizes(JSON.parse(JSON.stringify(sizes)))).toEqual(sizes);
    for (const bad of [
      null,
      undefined,
      {},
      { month: [], open: "many" },
      { month: [["1"]], open: [] },
      { month: [["-1", 2]], open: [] },
      { month: [["1", 0]], open: [] },
      { month: [["1", 1.5]], open: [] },
      { month: [7], open: [] },
    ]) {
      expect(parsePoolSizes(bad)).toBeNull();
    }
  });
});
