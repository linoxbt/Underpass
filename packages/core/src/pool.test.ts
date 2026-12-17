import { describe, expect, it } from "vitest";
import { ANONYMITY_GATE_DEFAULTS, MAX_BNB_RELAY_FEE_WEI, MIN_BNB_DEPOSIT_WEI } from "./pool";

describe("pool constants", () => {
  it("matches the BNB pool limits", () => {
    expect(MIN_BNB_DEPOSIT_WEI).toBe(20_000_000_000_000_000n);
    expect(MAX_BNB_RELAY_FEE_WEI).toBe(2_000_000_000_000_000_000n);
  });

  it("gates on 20 later deposits and 24 hours", () => {
    expect(ANONYMITY_GATE_DEFAULTS).toEqual({ minLaterDeposits: 20, minAgeSeconds: 86_400 });
  });
});
