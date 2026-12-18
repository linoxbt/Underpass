import { describe, expect, it } from "vitest";
import {
  countLaterDeposits,
  depositRatePerDay,
  estimateGateWait,
  evaluateGate,
  ownCommitments,
} from "./gate";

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
