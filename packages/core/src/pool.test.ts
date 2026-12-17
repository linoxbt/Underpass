import { describe, expect, it } from "vitest";
import { getNetworkConfig } from "./network";
import { ANONYMITY_GATE_DEFAULTS } from "./pool";

describe("pool limits", () => {
  it("matches the BNB mainnet pool", () => {
    const pools = getNetworkConfig("mainnet").privacyPools;
    expect(pools?.nativeMinDepositWei).toBe(20_000_000_000_000_000n);
    expect(pools?.nativeMaxRelayFeeWei).toBe(2_000_000_000_000_000_000n);
  });

  it("gates on 20 later deposits and 24 hours", () => {
    expect(ANONYMITY_GATE_DEFAULTS).toEqual({ minLaterDeposits: 20, minAgeSeconds: 86_400 });
  });
});
