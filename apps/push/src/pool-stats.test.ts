import { describe, expect, it } from "vitest";
import { poolStats } from "./pool-stats";

const BNB = "0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE";
const DAY = 86_400;

describe("poolStats", () => {
  it("counts the asset's deposits in all, over 30 days, and per day", () => {
    const now = 100 * DAY;
    const deposits = [
      { asset: BNB, timestamp: now - 40 * DAY },
      { asset: BNB.toLowerCase(), timestamp: now - 10 * DAY },
      { asset: BNB, timestamp: now - DAY },
      { asset: "0x55d398326f99059fF775485246999027B3197955", timestamp: now - DAY },
    ];
    expect(poolStats(deposits, BNB, now)).toEqual({ total: 3, month: 2, rate: 2 / 30, at: now });
  });
});
