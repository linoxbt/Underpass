import { describe, expect, it } from "vitest";
import { timingExposure } from "./timing";

const H = 3600;
const D = 86_400;
const RULE = { label: "rule", minLaterDeposits: 5, minAgeSeconds: D };
const W = [
  { label: "35 min", seconds: 35 * 60 },
  { label: "1 day", seconds: D },
];

describe("timingExposure", () => {
  // One deposit a day at noon, alternating 0.02 and 0.1 BNB, for 20 days.
  const deps = Array.from({ length: 20 }, (_, i) => ({
    timestamp: i * D + 12 * H,
    value: i % 2 ? 10n ** 17n : 2n * 10n ** 16n,
  }));
  const now = 20 * D;

  it("finds every deposit alone within 35 minutes in a pool that takes one a day", () => {
    const [m35] = timingExposure(deps, now, W, RULE, 30 * D);
    expect(m35).toMatchObject({ label: "35 min", considered: 20, alone: 20, median: 0 });
  });

  it("counts the deposit exactly one day later as in between", () => {
    const [, d1] = timingExposure(deps, now, W, RULE, 30 * D);
    // The last deposit's day has not closed yet.
    expect(d1).toMatchObject({ considered: 19, alone: 0, median: 1 });
    // The next deposit is always the other size.
    expect(d1?.aloneSameSize).toBe(19);
  });

  it("waits for five later deposits and a day under the rule", () => {
    const rule = timingExposure(deps, now, W, RULE, 30 * D)[2];
    expect(rule).toMatchObject({ label: "rule", considered: 15, alone: 0, median: 5 });
    expect(rule?.medianWaitSeconds).toBe(5 * D);
    // Of five later deposits, two are the same size.
    expect(rule?.medianSameSize).toBe(2);
  });

  it("measures only deposits inside the window it was given", () => {
    const [m35] = timingExposure(deps, now, W, RULE, 5 * D);
    expect(m35?.considered).toBe(5);
  });

  it("treats a burst of deposits as cover for one another", () => {
    const burst = [0, 60, 120].map((s) => ({ timestamp: 1000 + s, value: 1n }));
    const [m35] = timingExposure(burst, 10 * D, W, RULE, 30 * D);
    expect(m35).toMatchObject({ considered: 3, alone: 1, median: 1 });
  });
});
