import { describe, expect, it } from "vitest";
import {
  countLaterDeposits,
  depositRatePerDay,
  estimateGateWait,
  evaluateGate,
  gateOpenedAt,
  laterDepositTimes,
  ownCommitments,
  pickReleaseDelaySeconds,
  RELEASE_DELAY,
  releaseWindowOf,
  releaseWaitSeconds,
  waitRuleOf,
} from "./gate";
import { ANONYMITY_GATE_DEFAULTS, DEFAULT_WAIT, WAIT_DEPOSITS, waitRule } from "./pool";

const BNB = "0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE";
const DAY = 86_400;

describe("anonymity gate", () => {
  it("counts only later deposits of the same asset, case-insensitively", () => {
    const deposits = [
      { asset: BNB, timestamp: 100 },
      { asset: BNB.toLowerCase(), timestamp: 200 },
      { asset: "0x55d398326f99059fF775485246999027B3197955", timestamp: 300 },
      { asset: BNB, timestamp: 50 },
    ];
    expect(countLaterDeposits(deposits, BNB, 100)).toBe(1);
  });

  it("counts only later deposits large enough to have paid the withdrawal", () => {
    const deposits = [
      { asset: BNB, timestamp: 200, value: 10n ** 15n },
      { asset: BNB, timestamp: 300, value: 2n * 10n ** 16n },
      { asset: BNB, timestamp: 400, value: 5n * 10n ** 16n },
      { asset: BNB, timestamp: 500 }, // a source with no value can't be ruled out
    ];
    const min = 2n * 10n ** 16n;
    expect(countLaterDeposits(deposits, BNB, 100)).toBe(4);
    expect(laterDepositTimes(deposits, BNB, 100, new Set(), min)).toEqual([300, 400, 500]);
    expect(depositRatePerDay(deposits, BNB, 1000, 1, min)).toBe(3);
  });

  it("leaves the user's own later deposits out of the crowd", () => {
    const deposits = [
      { asset: BNB, timestamp: 200, commitment: 11n },
      { asset: BNB, timestamp: 300, commitment: 12n },
      { asset: BNB, timestamp: 400 },
    ];
    const own = ownCommitments([
      { facts: { noteCommitment: "0x0b" } },
      { facts: { noteCommitment: "not-a-number" } },
      { facts: {} },
    ]);
    expect([...own]).toEqual([11n]);
    expect(countLaterDeposits(deposits, BNB, 100)).toBe(3);
    expect(countLaterDeposits(deposits, BNB, 100, own)).toBe(2);
  });

  it("opens only when both the deposit count and the age are met", () => {
    expect(evaluateGate(0, 5, DAY).ready).toBe(true);
    expect(evaluateGate(0, 4, DAY)).toMatchObject({
      ready: false,
      depositsNeeded: 1,
      secondsNeeded: 0,
    });
    expect(evaluateGate(0, 9, DAY - 10)).toMatchObject({
      ready: false,
      depositsNeeded: 0,
      secondsNeeded: 10,
    });
  });

  it("estimates the wait from the pool's deposit rate", () => {
    const status = evaluateGate(0, 2, 2 * DAY);
    expect(estimateGateWait(status, 1)).toBe(3 * DAY);
    expect(estimateGateWait(status, 0)).toBeNull();
    expect(estimateGateWait(evaluateGate(0, 5, DAY - 60), 0)).toBe(60);
    expect(estimateGateWait(evaluateGate(0, 5, DAY), 0)).toBe(0);
  });

  it("measures the deposit rate over a window", () => {
    const now = 40 * DAY;
    const deposits = Array.from({ length: 30 }, (_, i) => ({
      asset: BNB,
      timestamp: now - i * DAY - 1,
    }));
    expect(depositRatePerDay(deposits, BNB, now, 30)).toBe(1);
  });
});

describe("release delay", () => {
  const rule = { minLaterDeposits: 5, minAgeSeconds: 86_400 };
  it("opens the gate at the later of the minimum age and the deposit that fills the crowd", () => {
    expect(gateOpenedAt(1_000, [2_000, 3_000, 4_000, 5_000], rule)).toBeNull();
    expect(gateOpenedAt(1_000, [2_000, 3_000, 4_000, 5_000, 6_000], rule)).toBe(87_400);
    expect(gateOpenedAt(1_000, [2_000, 3_000, 4_000, 5_000, 100_000], rule)).toBe(100_000);
  });

  it("draws the delay inside the window and refuses a bad random number", () => {
    expect(pickReleaseDelaySeconds(0)).toBe(RELEASE_DELAY.minSeconds);
    expect(pickReleaseDelaySeconds(0.999999)).toBeLessThan(RELEASE_DELAY.maxSeconds);
    expect(() => pickReleaseDelaySeconds(1)).toThrow(RangeError);
  });

  it("counts the wait from when the gate opened, not from now", () => {
    const later = [2_000, 3_000, 4_000, 5_000, 100_000];
    expect(releaseWaitSeconds(1_000, later, 100_000, 3_600, rule)).toBe(3_600);
    expect(releaseWaitSeconds(1_000, later, 103_000, 3_600, rule)).toBe(600);
    expect(releaseWaitSeconds(1_000, later, 200_000, 3_600, rule)).toBe(0);
  });

  it("lists later deposits oldest first, leaving out the user's own", () => {
    const deps = [
      { asset: "A", timestamp: 30, commitment: 3n },
      { asset: "A", timestamp: 10, commitment: 1n },
      { asset: "a", timestamp: 20, commitment: 2n },
      { asset: "B", timestamp: 40, commitment: 4n },
    ];
    expect(laterDepositTimes(deps, "A", 5, new Set([2n]))).toEqual([10, 30]);
  });
});

describe("the chosen wait", () => {
  it("keeps the older rule for a transfer that never chose one", () => {
    expect(waitRuleOf({})).toBe(ANONYMITY_GATE_DEFAULTS);
    expect(releaseWindowOf({})).toBe(RELEASE_DELAY);
  });

  it("starts at one later deposit, and each one more adds to the shortest wait", () => {
    expect(DEFAULT_WAIT).toEqual({ minLaterDeposits: 1, minAgeSeconds: 6 * 3600 });
    expect(waitRuleOf({ waitDeposits: 3 })).toEqual({
      minLaterDeposits: 3,
      minAgeSeconds: 18 * 3600,
    });
    expect(waitRuleOf({ waitDeposits: 8 })).toEqual({ minLaterDeposits: 8, minAgeSeconds: DAY });
    expect(releaseWindowOf({ waitDeposits: 1 })).toEqual({
      minSeconds: 3600,
      maxSeconds: 6 * 3600,
    });
    expect(releaseWindowOf({ waitDeposits: 2 })).toEqual(RELEASE_DELAY);
  });

  it("never lets a wait leave with no one else's deposit after it", () => {
    for (const n of [0, -3, 0.2, Number.NaN]) expect(waitRule(n).minLaterDeposits).toBe(1);
    expect(waitRule(99).minLaterDeposits).toBe(WAIT_DEPOSITS.max);
    expect(evaluateGate(0, 0, 30 * DAY, DEFAULT_WAIT).ready).toBe(false);
    expect(evaluateGate(0, 1, DEFAULT_WAIT.minAgeSeconds, DEFAULT_WAIT).ready).toBe(true);
    expect(evaluateGate(0, 1, DEFAULT_WAIT.minAgeSeconds - 1, DEFAULT_WAIT).ready).toBe(false);
  });
});
