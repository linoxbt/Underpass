import { describe, expect, it } from "vitest";
import {
  buildPoolTick,
  buildPoolTicks,
  coarseWatchSize,
  coarseWatchTime,
  latestTickDeposit,
  tickFor,
  evaluateWatch,
  notificationFor,
  parsePoolTick,
  TICK_MAX_DEPOSITS,
  TICK_MAX_EXTRA_DEPOSITS,
  watchSize,
  type Watch,
} from "./notify";

const BNB = "0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE";
const USDT = "0x55d398326f99059ff775485246999027b3197955";
const DAY = 86_400;
const NOW = 1_800_000_000;

const watch = (depositedAt: number, kind: Watch["kind"] = "bridge-out"): Watch => ({
  id: "t1",
  kind,
  asset: BNB,
  depositedAt,
});

describe("buildPoolTick", () => {
  it("keeps only the asset's deposits in the window, oldest first", () => {
    const tick = buildPoolTick(
      [
        { asset: BNB, timestamp: NOW - 2 * DAY },
        { asset: USDT, timestamp: NOW - DAY },
        { asset: BNB.toLowerCase(), timestamp: NOW - 3 * DAY },
        { asset: BNB, timestamp: NOW - 90 * DAY },
      ],
      BNB,
      NOW,
    );
    expect(tick.deposits).toEqual([NOW - 3 * DAY, NOW - 2 * DAY]);
    expect(tick.asset).toBe(BNB.toLowerCase());
    expect(tick.since).toBe(NOW - 60 * DAY);
  });

  it("caps the list and moves `since` to the oldest kept deposit", () => {
    const many = Array.from({ length: TICK_MAX_DEPOSITS + 10 }, (_, i) => ({
      asset: BNB,
      timestamp: NOW - 1000 + i,
    }));
    const tick = buildPoolTick(many, BNB, NOW);
    expect(tick.deposits).toHaveLength(TICK_MAX_DEPOSITS);
    expect(tick.since).toBe(NOW - 1000 + 10);
  });

  it("stays under the 4 KB push payload limit at the cap", () => {
    const many = Array.from({ length: 400 }, (_, i) => ({ asset: BNB, timestamp: NOW - i }));
    expect(JSON.stringify(buildPoolTick(many, BNB, NOW)).length).toBeLessThan(3500);
  });
});

describe("parsePoolTick", () => {
  it("accepts a built tick and rejects malformed ones", () => {
    const tick = buildPoolTick([{ asset: BNB, timestamp: NOW }], BNB, NOW);
    expect(parsePoolTick(JSON.parse(JSON.stringify(tick)))).toEqual(tick);
    expect(parsePoolTick(null)).toBeNull();
    expect(parsePoolTick({ ...tick, v: 2 })).toBeNull();
    expect(parsePoolTick({ ...tick, deposits: ["1"] })).toBeNull();
    expect(parsePoolTick({ ...tick, at: -1 })).toBeNull();
  });
});

describe("evaluateWatch", () => {
  const tickWith = (times: number[]) =>
    buildPoolTick(
      times.map((timestamp) => ({ asset: BNB, timestamp })),
      BNB,
      NOW,
    );

  it("waits for both the 24 hours and 5 later deposits", () => {
    const dep = NOW - 2 * DAY;
    const four = tickWith([dep, dep + 1, dep + 2, dep + 3, dep + 4]);
    expect(evaluateWatch(watch(dep), four, NOW)).toMatchObject({
      ready: false,
      laterDeposits: 4,
      depositsNeeded: 1,
      secondsNeeded: 0,
    });
    const five = tickWith([dep, dep + 1, dep + 2, dep + 3, dep + 4, dep + 5]);
    expect(evaluateWatch(watch(dep), five, NOW).ready).toBe(true);
    const young = NOW - 3600;
    const busy = tickWith([young + 1, young + 2, young + 3, young + 4, young + 5]);
    expect(evaluateWatch(watch(young), busy, NOW)).toMatchObject({
      ready: false,
      depositsNeeded: 0,
      secondsNeeded: DAY - 3600,
    });
  });

  it("follows the standard rule and its random wait for a watch that asked for it", () => {
    const dep = NOW - 10 * 3600;
    const w = { ...watch(dep), standard: true };
    expect(evaluateWatch(w, tickWith([dep]), NOW)).toMatchObject({
      ready: false,
      depositsNeeded: 1,
      secondsNeeded: 0,
    });
    const one = tickWith([dep, dep + 60]);
    expect(evaluateWatch(w, one, NOW).ready).toBe(true);
    expect(evaluateWatch(watch(dep), one, NOW).ready).toBe(false);
    // Opened 4 h ago (at 6 h old), with a 5 h random wait on top: 1 h to go.
    expect(evaluateWatch({ ...w, releaseDelay: 5 * 3600 }, one, NOW)).toMatchObject({
      ready: false,
      secondsNeeded: 3600,
    });
  });

  it("is ready at once in fast mode, waiting only on the ASP", () => {
    const young = NOW - 600;
    const empty = tickWith([young]);
    expect(evaluateWatch(watch(young), empty, NOW).ready).toBe(false);
    expect(evaluateWatch({ ...watch(young), fast: true }, empty, NOW).ready).toBe(true);
  });

  it("does not count the watch's own deposit", () => {
    const dep = NOW - 2 * DAY;
    expect(evaluateWatch(watch(dep), tickWith([dep]), NOW).laterDeposits).toBe(0);
  });

  it("doesn't count the user's own later deposits", () => {
    const dep = NOW - 2 * DAY;
    const five = tickWith([dep, dep + 1, dep + 2, dep + 3, dep + 4, dep + 5]);
    const mine = { ...watch(dep), ownLater: [dep + 2, dep + 4, dep - 9] };
    expect(evaluateWatch(mine, five, NOW)).toMatchObject({ ready: false, laterDeposits: 3 });
  });

  it("takes the deposit part as met for a deposit older than the tick's window", () => {
    expect(evaluateWatch(watch(NOW - 90 * DAY), tickWith([]), NOW).ready).toBe(true);
  });

  it("never marks a watch on another asset ready", () => {
    const tick = buildPoolTick([], USDT, NOW);
    expect(evaluateWatch(watch(NOW - 90 * DAY), tick, NOW).ready).toBe(false);
  });
});

describe("notificationFor", () => {
  const dep = NOW - 2 * DAY;
  const tick = buildPoolTick(
    [1, 2, 3, 4, 5].map((i) => ({ asset: BNB, timestamp: dep + i })),
    BNB,
    NOW,
  );

  it("says nothing with no watches", () => {
    expect(notificationFor([])).toBeNull();
  });

  it("points a ready bridge at its transfer", () => {
    const n = notificationFor([evaluateWatch(watch(dep), tick, NOW)]);
    expect(n).toMatchObject({
      tag: "underpass-ready",
      urgent: true,
      url: "/app/keep?dir=out&t=t1",
    });
  });

  it("only says 'may be ready' for a deposit still in the ASP's review", () => {
    const n = notificationFor([evaluateWatch({ ...watch(dep), inReview: true }, tick, NOW)]);
    expect(n).toMatchObject({ title: "Your transfer may be ready", urgent: true });
    expect(n?.body).toMatch(/check the ASP has approved it/);
  });

  it("leads with an approved bridge over one still in review", () => {
    const review = { ...watch(dep), id: "t9", inReview: true };
    const n = notificationFor([
      evaluateWatch(review, tick, NOW),
      evaluateWatch(watch(dep), tick, NOW),
    ]);
    expect(n).toMatchObject({
      title: "Your transfer is ready to finish",
      url: "/app/keep?dir=out&t=t1",
    });
  });

  it("points a ready exit at the exit page", () => {
    const n = notificationFor([evaluateWatch(watch(dep, "exit"), tick, NOW)]);
    expect(n).toMatchObject({ title: "Ready to withdraw", url: "/app/exit" });
  });

  it("reports progress of the closest watch while waiting", () => {
    const young = { ...watch(NOW - 3600), id: "t2" };
    const n = notificationFor([evaluateWatch(young, tick, NOW)]);
    expect(n).toMatchObject({ tag: "underpass-waiting", urgent: false });
    expect(n?.body).toBe(
      "0 of 5 later deposits, 23 h of the wait left. We'll tell you when it's ready.",
    );
  });
});

describe("evaluateWatch with a release delay", () => {
  it("is ready only once the transfer's own delay after the gate has passed", () => {
    const now = 1_000_000;
    const depositedAt = now - 3 * 86_400;
    // The fifth later deposit, which opened the gate, came an hour ago.
    const deposits = [1, 2, 3, 4].map((i) => depositedAt + i).concat([now - 3600]);
    const tick = { v: 1 as const, at: now, asset: "a", since: depositedAt - 10, deposits };
    const watch = { id: "x", kind: "bridge-out" as const, asset: "A", depositedAt };
    expect(evaluateWatch(watch, tick, now).ready).toBe(true);
    const delayed = evaluateWatch({ ...watch, releaseDelay: 2 * 3600 }, tick, now);
    expect(delayed.ready).toBe(false);
    expect(delayed.secondsNeeded).toBe(3600);
    expect(evaluateWatch({ ...watch, releaseDelay: 2 * 3600 }, tick, now + 3600).ready).toBe(true);
  });
});

describe("ticks for several pools", () => {
  const BNB = "0xBnB";
  const USDT = "0xPpUsdt";
  const now = 10_000_000;
  const deposits = [
    { asset: BNB, timestamp: now - 3000 },
    { asset: USDT, timestamp: now - 2000 },
    { asset: USDT, timestamp: now - 1000 },
  ];

  it("carries each pool's deposits and gives each watch its own pool", () => {
    const tick = buildPoolTicks(deposits, [BNB, USDT], now);
    expect(tick.deposits).toEqual([now - 3000]);
    expect(tickFor(tick, USDT)?.deposits).toEqual([now - 2000, now - 1000]);
    expect(tickFor(tick, BNB)).toBe(tick);
    expect(tickFor(tick, "0xother")).toBeNull();
    expect(latestTickDeposit(tick)).toBe(now - 1000);
  });

  it("survives a round trip through the push payload", () => {
    const tick = buildPoolTicks(deposits, [BNB, USDT], now);
    const back = parsePoolTick(JSON.parse(JSON.stringify(tick)));
    expect(back).toEqual(tick);
    expect(parsePoolTick({ ...tick, more: [{ asset: 1 }] })?.more).toBeUndefined();
  });

  it("lets a USDT watch become ready from USDT deposits", () => {
    const tick = buildPoolTicks(
      [1, 2, 3, 4, 5].map((i) => ({ asset: USDT, timestamp: now - 1000 + i })),
      [BNB, USDT],
      now,
    );
    const watch = {
      id: "w",
      kind: "bridge-out" as const,
      asset: USDT,
      depositedAt: now - 2 * 86_400,
    };
    const sub = tickFor(tick, USDT);
    expect(sub && evaluateWatch(watch, sub, now).ready).toBe(true);
  });
});

describe("tick size", () => {
  it("fits a web push payload with both pools full", () => {
    const now = 1_800_000_000;
    const deposits = Array.from({ length: 600 }, (_, i) => ({
      asset:
        i % 2
          ? "0x55d398326f99059ff775485246999027b3197955"
          : "0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE",
      timestamp: now - 1000 - i,
    }));
    const tick = buildPoolTicks(
      deposits,
      ["0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE", "0x55d398326f99059ff775485246999027b3197955"],
      now,
    );
    expect(new TextEncoder().encode(JSON.stringify(tick)).length).toBeLessThan(3800);
  });
});

describe("deposit sizes in a tick", () => {
  const bnb = (hundredths: number) => BigInt(hundredths) * 10n ** 16n;
  const dep = NOW - 3 * DAY;
  const later = (sizes: number[]) =>
    buildPoolTick(
      sizes.map((s, i) => ({ asset: BNB, timestamp: dep + 1 + i, value: bnb(s) })),
      BNB,
      NOW,
    );

  it("counts only deposits at least as large as the watched one, as the app does", () => {
    const tick = later([2, 2, 5, 2, 10, 2, 5]);
    expect(tick.sizes).toEqual([2, 2, 5, 2, 10, 2, 5]);
    const big = { ...watch(dep), size: watchSize(bnb(5)) };
    expect(evaluateWatch(big, tick, NOW)).toMatchObject({ ready: false, laterDeposits: 3 });
    const small = { ...watch(dep), size: watchSize(bnb(2)) };
    expect(evaluateWatch(small, tick, NOW)).toMatchObject({ ready: true, laterDeposits: 7 });
  });

  it("takes off the user's own deposit only when it was counted", () => {
    const tick = later([2, 5, 5]);
    const own = { ...watch(dep), size: 5, ownLater: [dep + 1, dep + 2] };
    expect(evaluateWatch(own, tick, NOW).laterDeposits).toBe(1);
  });

  it("rounds so a smaller deposit never counts for a larger one", () => {
    expect(watchSize(bnb(2) + 1n)).toBe(3);
    expect(later([2]).sizes).toEqual([2]);
    expect(watchSize(bnb(2))).toBe(2);
  });

  it("leaves out deposits taken back in public, and sizes it doesn't know", () => {
    const tick = buildPoolTick(
      [
        { asset: BNB, timestamp: dep + 1, value: bnb(2), exited: true },
        { asset: BNB, timestamp: dep + 2, value: bnb(2) },
      ],
      BNB,
      NOW,
    );
    expect(tick.deposits).toEqual([dep + 2]);
    expect(buildPoolTick([{ asset: BNB, timestamp: dep }], BNB, NOW)).not.toHaveProperty("sizes");
  });

  it("survives the wire, drops sizes that don't line up, and fits a push at the cap", () => {
    const many = (asset: string, n: number) =>
      Array.from({ length: n }, (_, i) => ({ asset, timestamp: NOW - i, value: bnb(999_999) }));
    const tick = buildPoolTicks([...many(BNB, 400), ...many(USDT, 400)], [BNB, USDT], NOW);
    expect(tick.deposits).toHaveLength(TICK_MAX_DEPOSITS);
    expect(tick.more?.[0]?.deposits).toHaveLength(TICK_MAX_EXTRA_DEPOSITS);
    const wire = JSON.stringify(tick);
    expect(wire.length).toBeLessThan(3_990);
    expect(parsePoolTick(JSON.parse(wire))).toEqual(tick);
    expect(parsePoolTick({ ...tick, sizes: [1, 2] })).not.toHaveProperty("sizes");
  });
});

describe("what a watch stores on the device", () => {
  const bnb = (hundredths: number) => BigInt(hundredths) * 10n ** 16n;

  it("keeps a size to two significant figures, rounded up", () => {
    expect(coarseWatchSize(bnb(10))).toBe(10);
    expect(coarseWatchSize(bnb(25))).toBe(25);
    expect(coarseWatchSize(bnb(100))).toBe(100);
    expect(coarseWatchSize(bnb(1234))).toBe(1300);
    expect(coarseWatchSize(bnb(123) + 1n)).toBe(130);
    expect(coarseWatchSize(bnb(5000))).toBe(5000);
    expect(coarseWatchSize(bnb(9_999))).toBe(10_000);
    // Never smaller than the exact size, so a smaller deposit never counts for it.
    for (const h of [7, 99, 101, 555, 12_345, 987_654]) {
      expect(coarseWatchSize(bnb(h))).toBeGreaterThanOrEqual(watchSize(bnb(h)));
    }
  });

  it("keeps a deposit's time as the next whole hour", () => {
    expect(coarseWatchTime(7200)).toBe(7200);
    expect(coarseWatchTime(7201)).toBe(10_800);
    expect(coarseWatchTime(NOW + 1) % 3600).toBe(0);
  });

  it("takes a count of own later deposits off without their times, never early", () => {
    const dep = NOW - 2 * DAY;
    const tick = buildPoolTick(
      [1, 2, 3, 4, 5, 6, 7].map((i) => ({ asset: BNB, timestamp: dep + i * 3600 })),
      BNB,
      NOW,
    );
    const counted = { ...watch(coarseWatchTime(dep)), ownLaterCount: 2 };
    expect(evaluateWatch(counted, tick, NOW)).toMatchObject({ ready: true, laterDeposits: 5 });
    expect(evaluateWatch({ ...counted, ownLaterCount: 3 }, tick, NOW)).toMatchObject({
      ready: false,
      laterDeposits: 4,
    });
    // With a release delay, the earliest later deposits come off, so the gate opens later.
    const delayed = { ...counted, releaseDelay: 3600 };
    const byTimes = {
      ...watch(coarseWatchTime(dep)),
      releaseDelay: 3600,
      ownLater: [dep + 6 * 3600, dep + 7 * 3600],
    };
    expect(evaluateWatch(delayed, tick, NOW).secondsNeeded).toBeGreaterThanOrEqual(
      evaluateWatch(byTimes, tick, NOW).secondsNeeded,
    );
  });
});
