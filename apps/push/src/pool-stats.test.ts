import { describe, expect, it } from "vitest";
import { depositEvents } from "./asp";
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
    expect(s.gateWait).toBe(75 * DAY);
  });

  it("waits the 24 hours on a busy pool and has no estimate on a silent one", () => {
    const now = 100 * DAY;
    const busy = Array.from({ length: 300 }, (_, i) => ({ asset: BNB, timestamp: now - i * 8000 }));
    expect(poolStats(busy, BNB, now).gateWait).toBe(DAY);
    expect(poolStats([], BNB, now).gateWait).toBeNull();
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

describe("depositEvents", () => {
  it("reads each deposit's size and marks the ones taken back in public", () => {
    const row = (outputCommitment: string, depositedValue: string) => ({
      asset: BNB,
      blockTimestamp: "2026-12-20T00:00:00.000Z",
      depositedValue,
      outputCommitment,
    });
    const events = depositEvents({
      deposits: [row("1", "20000000000000000"), row("2", "50000000000000000")],
      ragequits: [{ commitment: "2" }],
    });
    expect(events[0]).toEqual({ asset: BNB, timestamp: 1_797_724_800, value: 2n * 10n ** 16n });
    expect(events[1]?.exited).toBe(true);
    const s = poolStats(events, BNB, 1_797_724_800 + DAY);
    expect(s.total).toBe(2);
    expect(s.sizes.open).toEqual([["20000000000000000", 1]]);
  });
});
