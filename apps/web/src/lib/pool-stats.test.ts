import { describe, expect, it } from "vitest";
import { atAmount, parsePoolNumbers } from "./pool-stats";

describe("parsePoolNumbers", () => {
  const bnb = { total: 113, month: 26, rate: 0.87, gateWait: 518_400, at: 1 };

  it("reads BNB at the top level and ppUSDT beside it", () => {
    const n = parsePoolNumbers({
      ...bnb,
      ppUsdt: { total: 95, month: 54, rate: 1.8, gateWait: 240_000 },
    });
    expect(n?.bnb).toEqual({ total: 113, month: 26, rate: 0.87, gateWait: 518_400 });
    expect(n?.ppUsdt?.gateWait).toBe(240_000);
  });

  it("accepts the older answer with no gate wait or ppUSDT", () => {
    const n = parsePoolNumbers({ total: 1, month: 1, rate: 0.1, at: 1 });
    expect(n).toEqual({ bnb: { total: 1, month: 1, rate: 0.1, gateWait: null }, ppUsdt: null });
  });

  it("keeps a quiet pool's missing estimate and rejects junk", () => {
    expect(parsePoolNumbers({ ...bnb, gateWait: null })?.bnb.gateWait).toBeNull();
    expect(parsePoolNumbers({ message: "unavailable" })).toBeNull();
    expect(parsePoolNumbers({ ...bnb, gateWait: "soon" })).toBeNull();
  });
});

describe("deposits by day", () => {
  const base = { total: 3, month: 3, rate: 0.1, gateWait: 1, at: 1_766_620_800 };

  it("dates the counts back from the time the numbers were made", () => {
    expect(parsePoolNumbers({ ...base, days: [1, 0, 2] })?.bnb.days).toEqual([
      { day: "2025-12-23", count: 1 },
      { day: "2025-12-24", count: 0 },
      { day: "2025-12-25", count: 2 },
    ]);
  });

  it("leaves the chart out when the counts are missing or malformed", () => {
    expect(parsePoolNumbers(base)?.bnb).not.toHaveProperty("days");
    expect(parsePoolNumbers({ ...base, days: [1, -1] })?.bnb).not.toHaveProperty("days");
    expect(parsePoolNumbers({ ...base, days: ["1"] })?.bnb).not.toHaveProperty("days");
  });
});

describe("atAmount", () => {
  it("waits for and hides among deposits at least as large as the amount", () => {
    const n = parsePoolNumbers({
      total: 5,
      month: 3,
      rate: 0.1,
      gateWait: 1,
      recent: ["20", "20", "50"],
      crowd: ["20", "20", "20", "50", "100"],
    });
    // 3 deposits of 20 or more in 30 days: one takes 10 days. Only 1 of 50 or more: 30 days.
    expect(atAmount(n?.bnb, 20n)).toEqual({ wait: 10 * 86_400, crowd: 5 });
    expect(atAmount(n?.bnb, 50n)).toEqual({ wait: 30 * 86_400, crowd: 2 });
    expect(atAmount(n?.bnb, 200n)).toEqual({ wait: null, crowd: 0 });
  });

  it("gives nothing without per-size values or with a malformed list", () => {
    expect(atAmount(parsePoolNumbers({ total: 1, month: 1, rate: 1, gateWait: 1 })?.bnb, 1n)).toBe(
      undefined,
    );
    const bad = parsePoolNumbers({
      total: 1,
      month: 1,
      rate: 1,
      gateWait: 1,
      recent: ["x"],
      crowd: [],
    });
    expect(atAmount(bad?.bnb, 1n)).toBe(undefined);
  });
});
