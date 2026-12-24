import { createTransfer, newTransferId, type Transfer } from "@underpass/core";
import { describe, expect, it, vi } from "vitest";

vi.mock("./network", async () => {
  const { getNetworkConfig } = await import("@underpass/core");
  return { network: getNetworkConfig("mainnet") };
});

const { nextRenewal, ownLaterCountOf, RENEW_MIN_MS, RENEW_SPREAD_MS, watchFor } =
  await import("./notify");

const BNB = "0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE";

function gated(facts: Partial<Transfer["facts"]> = {}): Transfer {
  const t = createTransfer("out", "mainnet", newTransferId(), 1);
  return { ...t, step: "gated", facts: { ...t.facts, ...facts } } as Transfer;
}

describe("renewal schedule", () => {
  it("is due 20 to 28 hours after the last renewal, at random", () => {
    expect(nextRenewal(0, 0)).toBe(RENEW_MIN_MS);
    expect(nextRenewal(0, 0.999999)).toBeLessThan(RENEW_MIN_MS + RENEW_SPREAD_MS);
    expect(RENEW_MIN_MS).toBe(20 * 3600_000);
    expect(RENEW_SPREAD_MS).toBe(8 * 3600_000);
  });
});

describe("what a watch keeps on the device", () => {
  const dep = { asset: BNB, timestamp: 1_800_001_234, value: 123_456_789_000_000_000n };

  it("keeps the hour after the deposit and its size to two figures, not the exact values", () => {
    const w = watchFor(gated({ releaseDelaySeconds: 5_000 }), dep, []);
    expect(w.depositedAt).toBe(1_800_003_600);
    expect(w.size).toBe(13); // 0.1234... BNB kept as 0.13
    expect(w.releaseDelay).toBe(7_200);
    expect(w).not.toHaveProperty("ownLater");
    expect(JSON.stringify(w)).not.toContain("1234");
  });

  it("counts the user's own later deposits of the asset without keeping their times", () => {
    const own = [
      { asset: BNB, timestamp: dep.timestamp - 10 },
      { asset: BNB, timestamp: dep.timestamp + 10 },
      { asset: BNB.toLowerCase(), timestamp: dep.timestamp + 99 },
      { asset: "0x55d398326f99059ff775485246999027b3197955", timestamp: dep.timestamp + 5 },
    ];
    expect(ownLaterCountOf(own, dep)).toEqual({ ownLaterCount: 2 });
    expect(ownLaterCountOf([], dep)).toEqual({});
    expect(watchFor(gated(), dep, own).ownLaterCount).toBe(2);
  });
});
