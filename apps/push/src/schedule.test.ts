import { buildPoolTick } from "@underpass/core";
import { describe, expect, it } from "vitest";
import { HEARTBEAT_SECONDS, shouldBroadcast, stateAfter } from "./schedule";

const BNB = "0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE";
const NOW = 1_800_000_000;
const tick = (times: number[], at = NOW) =>
  buildPoolTick(
    times.map((timestamp) => ({ asset: BNB, timestamp })),
    BNB,
    at,
  );

describe("shouldBroadcast", () => {
  it("sends the first tick", () => {
    expect(shouldBroadcast(null, tick([]))).toBe(true);
  });

  it("sends when a new deposit appears", () => {
    const prev = stateAfter(tick([NOW - 100], NOW - 60));
    expect(shouldBroadcast(prev, tick([NOW - 100, NOW - 10]))).toBe(true);
  });

  it("stays quiet with nothing new until the heartbeat is due", () => {
    const prev = stateAfter(tick([NOW - 100], NOW - 60));
    expect(shouldBroadcast(prev, tick([NOW - 100]))).toBe(false);
    expect(shouldBroadcast(prev, tick([NOW - 100], NOW - 60 + HEARTBEAT_SECONDS))).toBe(true);
  });
});
