import { describe, expect, it } from "vitest";
import { parsePoolNumbers } from "./pool-stats";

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
