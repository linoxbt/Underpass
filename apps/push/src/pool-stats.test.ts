import { describe, expect, it } from "vitest";
import { allPoolStats, poolStats } from "./pool-stats";

const BNB = "0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE";
const PPUSDT = "0x6C17bE9c864254CA4b2d36223f31AdE94B4d64c2";
const DAY = 86_400;

describe("poolStats", () => {
  it("counts the asset's deposits in all, over 30 days, and per day", () => {
    const now = 100 * DAY;
    const deposits = [
      { asset: BNB, timestamp: now - 40 * DAY },
      { asset: BNB.toLowerCase(), timestamp: now - 10 * DAY },
      { asset: BNB, timestamp: now - DAY },
      { asset: PPUSDT, timestamp: now - DAY },
    ];
    const s = poolStats(deposits, BNB, now);
    expect(s).toMatchObject({ total: 3, month: 2, rate: 2 / 30, at: now });
    // 5 later deposits at 2 per 30 days take 75 days, longer than the 24 hours.
    expect(s.gateWait).toBe(15 * DAY);
  });

  it("waits the 24 hours on a busy pool and has no estimate on a silent one", () => {
    const now = 100 * DAY;
    const busy = Array.from({ length: 300 }, (_, i) => ({ asset: BNB, timestamp: now - i * 8000 }));
    expect(poolStats(busy, BNB, now).gateWait).toBe(DAY / 4);
    expect(poolStats([], BNB, now).gateWait).toBeNull();
  });
});

describe("poolStats by size", () => {
  it("lists the values the rule counts, leaving out exited deposits, and rates only those", () => {
    const now = 100 * DAY;
    const deposits = [
      { asset: BNB, timestamp: now - 40 * DAY, value: 50n },
      { asset: BNB, timestamp: now - 10 * DAY, value: 20n },
      { asset: BNB, timestamp: now - 5 * DAY, value: 20n, exited: true },
      { asset: BNB, timestamp: now - DAY, value: 100n },
    ];
    const s = poolStats(deposits, BNB, now);
    expect(s.total).toBe(4);
    expect(s.recent).toEqual(["100", "20"]);
    expect(s.crowd).toEqual(["100", "20", "50"]);
    // The exited deposit is not part of the rate the wait is worked out from.
    expect(s.rate).toBe(2 / 30);
  });
});

describe("poolStats by day", () => {
  it("counts each of the last 30 UTC days, today last", () => {
    const now = 100 * DAY + 3600;
    const deposits = [
      { asset: BNB, timestamp: now - 60 },
      { asset: BNB, timestamp: 100 * DAY - 1 },
      { asset: BNB, timestamp: 71 * DAY },
      { asset: BNB, timestamp: 71 * DAY - 1 },
      { asset: PPUSDT, timestamp: now },
    ];
    const { days } = poolStats(deposits, BNB, now);
    expect(days).toHaveLength(30);
    expect([days[0], days[28], days[29]]).toEqual([1, 1, 1]);
    expect(days.reduce((a, b) => a + b, 0)).toBe(3);
  });
});

describe("allPoolStats", () => {
  it("keeps BNB at the top level and adds ppUSDT", () => {
    const now = 100 * DAY;
    const deposits = [
      { asset: BNB, timestamp: now - DAY },
      { asset: PPUSDT, timestamp: now - DAY },
      { asset: PPUSDT, timestamp: now - 2 * DAY },
    ];
    const s = allPoolStats(deposits, { bnb: BNB, ppUsdt: PPUSDT }, now);
    expect(s.total).toBe(1);
    expect(s.ppUsdt?.total).toBe(2);
    expect(allPoolStats(deposits, { bnb: BNB, ppUsdt: null }, now)).not.toHaveProperty("ppUsdt");
  });
});
