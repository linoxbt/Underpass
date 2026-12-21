import { describe, expect, it } from "vitest";
import {
  HOLD_DEFAULTS,
  MAX_PAYOUT_PARTS,
  PART_GAP_MS,
  SPLIT_MIN_PART_ZAT,
  maxPayoutParts,
  nextPartAmount,
  planPayoutParts,
} from "./hold";
import { applyEvent, createTransfer } from "./machine";
import type { TransferId } from "./bridge";

const NOW = Date.parse("2026-12-21T00:00:00Z");

/** A deterministic stand-in for the browser's random source. */
function seeded(seed: number): () => number {
  let x = seed >>> 0 || 1;
  return () => {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    return (x >>> 0) / 2 ** 32;
  };
}

describe("split release planning", () => {
  it("keeps a small hold in one part", () => {
    expect(maxPayoutParts(SPLIT_MIN_PART_ZAT * 3n)).toBe(1);
    const plan = planPayoutParts(NOW, SPLIT_MIN_PART_ZAT * 3n, seeded(1));
    expect(plan).toHaveLength(1);
    expect(plan[0]?.shareBps).toBe(10_000);
  });

  it("allows two parts from four minimum parts, three from eight", () => {
    expect(maxPayoutParts(SPLIT_MIN_PART_ZAT * 4n)).toBe(2);
    expect(maxPayoutParts(SPLIT_MIN_PART_ZAT * 8n)).toBe(MAX_PAYOUT_PARTS);
  });

  it("plans parts whose shares sum to the whole, in time order, inside the window", () => {
    for (let seed = 1; seed < 500; seed++) {
      const amount = SPLIT_MIN_PART_ZAT * BigInt(4 + (seed % 20));
      const plan = planPayoutParts(NOW, amount, seeded(seed));
      expect(plan.length).toBeGreaterThanOrEqual(1);
      expect(plan.length).toBeLessThanOrEqual(maxPayoutParts(amount));
      expect(plan.reduce((a, p) => a + p.shareBps, 0)).toBe(10_000);
      for (const [i, p] of plan.entries()) {
        expect(p.at).toBeGreaterThanOrEqual(NOW + HOLD_DEFAULTS.minHoldMs);
        // The gap rule may push the last parts a little past the window, never more.
        expect(p.at).toBeLessThanOrEqual(
          NOW + HOLD_DEFAULTS.maxHoldMs + PART_GAP_MS * (MAX_PAYOUT_PARTS - 1),
        );
        if (i > 0) expect(p.at - (plan[i - 1]?.at ?? 0)).toBeGreaterThanOrEqual(PART_GAP_MS);
        // Every part pays at least the minimum part.
        expect((amount * BigInt(p.shareBps)) / 10_000n).toBeGreaterThanOrEqual(SPLIT_MIN_PART_ZAT);
      }
    }
  });

  it("gives parts of different sizes, so no part equals the deposit or another part", () => {
    const sizes = new Set<number>();
    for (let seed = 1; seed < 50; seed++) {
      for (const p of planPayoutParts(NOW, SPLIT_MIN_PART_ZAT * 20n, seeded(seed)))
        sizes.add(p.shareBps);
    }
    expect(sizes.size).toBeGreaterThan(40);
  });
});

describe("nextPartAmount", () => {
  const plan = [
    { at: NOW + 1, shareBps: 3_000 },
    { at: NOW + 2, shareBps: 5_000 },
    { at: NOW + 3, shareBps: 2_000 },
  ];

  it("pays the head part's share of what is left", () => {
    const held = SPLIT_MIN_PART_ZAT * 100n;
    expect(nextPartAmount(held, plan)).toBe((held * 3_000n) / 10_000n);
    // After the first part, the second takes 5/7 of what remains.
    const rest = held - (held * 3_000n) / 10_000n;
    expect(nextPartAmount(rest, plan.slice(1))).toBe((rest * 5_000n) / 7_000n);
  });

  it("pays everything on the last part", () => {
    expect(nextPartAmount(123_456n, plan.slice(2))).toBe(123_456n);
    expect(nextPartAmount(123_456n, [])).toBe(123_456n);
  });

  it("never leaves dust behind in the private account", () => {
    const held = SPLIT_MIN_PART_ZAT + 10n;
    expect(nextPartAmount(held, plan)).toBe(held);
  });
});

describe("split release in the machine", () => {
  it("loops paying_out back to holding for each part, then delivers", () => {
    let t = createTransfer("out", "mainnet", "t1" as TransferId, NOW);
    for (const e of [
      "deposit_sent",
      "deposit_confirmed",
      "asp_approved",
      "gate_passed",
      "quote_accepted",
      "withdraw_confirmed",
      "swap_to_hold",
    ] as const)
      t = applyEvent(t, e, NOW);
    expect(t.step).toBe("holding");
    t = applyEvent(applyEvent(t, "payout_sent", NOW), "payout_part_paid", NOW);
    expect(t.step).toBe("holding");
    t = applyEvent(applyEvent(t, "payout_sent", NOW), "payout_succeeded", NOW);
    expect(t.step).toBe("delivered");
  });
});
