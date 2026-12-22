import { describe, expect, it } from "vitest";
import {
  MAX_SPLIT_PARTS,
  SPLIT_FEE_ALLOWANCE_WEI,
  SPLIT_GAP,
  SPLIT_MIN_PART_WEI,
  maxSplitParts,
  nextSplitAmount,
  planSplit,
  splitProblem,
  type SplitPart,
} from "./split";

const BNB = 10n ** 18n;
const bnb = (x: number) => (BigInt(Math.round(x * 1e6)) * BNB) / 1_000_000n;

/** A seeded generator, so a failure can be replayed. */
function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

describe("maxSplitParts", () => {
  it("fits parts of the minimum plus the fee allowance, at most five", () => {
    expect(maxSplitParts(bnb(0.005))).toBe(1);
    expect(maxSplitParts(bnb(0.011))).toBe(2);
    expect(maxSplitParts(bnb(0.02))).toBe(3);
    expect(maxSplitParts(bnb(0.05))).toBe(MAX_SPLIT_PARTS);
    expect(maxSplitParts(bnb(10))).toBe(MAX_SPLIT_PARTS);
  });
});

describe("splitProblem", () => {
  const a = ["u1aaa", "u1bbb", "u1ccc"];
  it("accepts a split the amount can carry", () => {
    expect(splitProblem(bnb(0.05), 3, a)).toBeNull();
    expect(splitProblem(bnb(0.05), 5, a.slice(0, 1))).toBeNull();
  });
  it("refuses bad counts, too many or repeated addresses, and too small an amount", () => {
    expect(splitProblem(bnb(0.05), 1, a.slice(0, 1))).toMatch(/2 to 5/);
    expect(splitProblem(bnb(0.05), 6, a)).toMatch(/2 to 5/);
    expect(splitProblem(bnb(0.05), 2, a)).toMatch(/one address per part/);
    expect(splitProblem(bnb(0.05), 3, [])).toMatch(/1 to 5/);
    expect(splitProblem(bnb(0.05), 3, ["u1aaa", "U1AAA"])).toMatch(/only once/);
    expect(splitProblem(bnb(0.02), 4, a)).toMatch(/at most 3/);
    expect(splitProblem(bnb(0.005), 2, a.slice(0, 1))).toMatch(/too small/);
  });
});

describe("planSplit", () => {
  it("sends every address at least one part, in time order with random gaps", () => {
    for (let seed = 1; seed < 200; seed++) {
      const rand = seeded(seed);
      const to = ["u1a", "u1b", "u1c"];
      const plan = planSplit(1_000, 5, to, rand);
      expect(plan).toHaveLength(5);
      for (const r of to) expect(plan.some((p) => p.to === r)).toBe(true);
      expect(plan[0]?.at).toBe(1_000);
      for (let i = 1; i < plan.length; i++) {
        const gap = (plan[i]?.at ?? 0) - (plan[i - 1]?.at ?? 0);
        expect(gap).toBeGreaterThanOrEqual(SPLIT_GAP.minMs);
        expect(gap).toBeLessThan(SPLIT_GAP.maxMs);
      }
      for (const p of plan) {
        expect(p.shareBps).toBeGreaterThanOrEqual(5_000);
        expect(p.shareBps).toBeLessThan(15_000);
      }
    }
  });
  it("refuses more addresses than parts", () => {
    expect(() => planSplit(0, 2, ["a", "b", "c"], Math.random)).toThrow();
  });
});

describe("nextSplitAmount", () => {
  it("leaves every later part at least its minimum, whatever the weights", () => {
    for (let seed = 1; seed < 300; seed++) {
      const rand = seeded(seed);
      const parts = 2 + Math.floor(rand() * 4);
      const amount = bnb(0.01 + rand() * 0.2);
      if (maxSplitParts(amount) < parts) continue;
      let plan: SplitPart[] = planSplit(0, parts, ["u1a"], rand);
      // The deposit's note: the amount less nothing (the deposit fee is on the way in).
      let note = amount;
      let paid = 0n;
      while (plan.length) {
        const part = nextSplitAmount(note, plan);
        if (part === null) {
          expect(plan).toHaveLength(1);
          // The last part takes the whole note, which must still cover a part.
          expect(note).toBeGreaterThanOrEqual(SPLIT_MIN_PART_WEI);
          paid += note;
          note = 0n;
        } else {
          expect(part).toBeGreaterThanOrEqual(SPLIT_MIN_PART_WEI);
          // The worst fee the allowance covers.
          const fee = SPLIT_FEE_ALLOWANCE_WEI;
          note -= part + fee;
          paid += part + fee;
        }
        plan = plan.slice(1);
      }
      expect(paid).toBe(amount);
    }
  });
  it("takes the whole note for the last part, or when the note is too small", () => {
    const p = (shareBps: number): SplitPart => ({ at: 0, shareBps, to: "u1a" });
    expect(nextSplitAmount(bnb(1), [p(10_000)])).toBeNull();
    expect(nextSplitAmount(bnb(0.008), [p(10_000), p(10_000)])).toBeNull();
    expect(nextSplitAmount(bnb(0.011), [p(10_000), p(10_000)])).toBe(SPLIT_MIN_PART_WEI);
  });
});
