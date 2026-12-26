import {
  countLaterDeposits,
  evaluateGate,
  releaseWaitSeconds,
  waitRuleOf,
  type GateRule,
  type PoolDepositEvent,
} from "./gate";

/**
 * Ready notifications without a server that knows whose deposit is whose.
 *
 * The push service broadcasts the same public "pool tick" to every subscriber: the times of
 * recent deposits of one asset, as the ASP publishes them. Each browser keeps its own watches
 * (a transfer id and its deposit's time) and decides on the device whether one is ready. The
 * service never receives a watch, so it can't tell which deposit, if any, a subscriber made.
 */

/** Push payloads are capped near 4 KB by the push services; this keeps a tick well under. */
export const TICK_MAX_DEPOSITS = 160;
export const TICK_WINDOW_DAYS = 60;

export type PoolTick = {
  v: 1;
  /** Unix seconds the tick was built. */
  at: number;
  asset: string;
  /** Unix seconds; deposits older than this are not in `deposits`. */
  since: number;
  /** Deposit times of `asset` at or after `since`, oldest first. */
  deposits: number[];
  /**
   * Each deposit's size in hundredths of the asset, rounded down, in the same order. A deposit
   * smaller than the watched one hides nothing, so the device leaves it out, as the app does.
   * Older workers ignore it.
   */
  sizes?: number[];
  /**
   * The same for the other pools (ppUSDT), in one push so each device shows one notification.
   * Older workers ignore it and read only the first pool.
   */
  more?: PoolSeries[];
};

/** One pool's recent deposit times within a tick. */
export type PoolSeries = { asset: string; since: number; deposits: number[]; sizes?: number[] };

/** Both pool assets have 18 decimals; sizes travel in hundredths of one. */
const SIZE_UNIT = 10n ** 16n;
/** A size for the tick: rounded down, so a deposit is never taken for larger than it is. */
const tickSize = (value: bigint) => Number(value / SIZE_UNIT);
/** A watched deposit's size: rounded up, so a smaller deposit is never counted for it. */
export const watchSize = (value: bigint) => Number((value + SIZE_UNIT - 1n) / SIZE_UNIT);

/**
 * What a watch stores on the device, which holds it unencrypted: the deposit's size rounded
 * up to two significant figures of hundredths (0.1234 BNB is kept as 0.13, 12.34 as 13), so
 * an odd amount no longer names the deposit. Round amounts, which the app asks for, keep
 * their value. Rounding up only ever leaves deposits out, so the device can be late, never early.
 */
export function coarseWatchSize(value: bigint): number {
  const exact = watchSize(value);
  if (exact < 100) return exact;
  const step = 10 ** (Math.floor(Math.log10(exact)) - 1);
  return Math.ceil(exact / step) * step;
}

/**
 * A deposit's time as a watch stores it: rounded up to the next whole hour. Deposits in the
 * hour before then are no longer counted, and the age is counted from the hour, so the device
 * can only be late, never early; the app checks the real wait before it moves anything.
 */
export function coarseWatchTime(unixSeconds: number): number {
  return Math.ceil(unixSeconds / 3600) * 3600;
}

/** Fewer deposits for the extra pools, so the whole tick stays under the push size cap. */
export const TICK_MAX_EXTRA_DEPOSITS = 40;

/** What waits on the gate: a bridge out's payout, or a bridge in's private exit. */
export type WatchKind = "bridge-out" | "exit";

/** Kept only on the device. No keys or addresses. */
export type Watch = {
  id: string;
  kind: WatchKind;
  asset: string;
  /** Unix seconds of the deposit's block. */
  depositedAt: number;
  /** The deposit's size in hundredths of the asset (see watchSize); smaller ones don't count. */
  size?: number;
  /** The ASP hadn't approved the deposit when the watch was saved. */
  inReview?: boolean;
  /**
   * Unix seconds of the user's own later deposits of `asset`. The gate doesn't count them,
   * since they hide nothing from the user, so the device takes them off the tick's count.
   * Older builds stored these; newer ones store only {@link Watch.ownLaterCount}.
   */
  ownLater?: number[];
  /**
   * How many of the user's own deposits of `asset` came after this one and are at least its
   * size. The device takes that many off the tick's count without knowing when they were.
   */
  ownLaterCount?: number;
  /** The user chose to go once the ASP approves, so only the review is waited on. */
  fast?: boolean;
  /** The transfer waits for the shorter standard rule. */
  standard?: boolean;
  /** The transfer's random wait after the gate opens, in seconds (see releaseDelaySeconds). */
  releaseDelay?: number;
};

export function buildPoolTick(
  deposits: readonly PoolDepositEvent[],
  asset: string,
  now: number,
  windowDays = TICK_WINDOW_DAYS,
  max = TICK_MAX_DEPOSITS,
): PoolTick {
  const a = asset.toLowerCase();
  let since = now - windowDays * 86_400;
  let kept = deposits
    // A deposit a ragequit has named hides no one, so the tick leaves it out.
    .filter((d) => d.asset.toLowerCase() === a && d.timestamp >= since && !d.exited)
    .sort((x, y) => x.timestamp - y.timestamp);
  if (kept.length > max) {
    kept = kept.slice(kept.length - max);
    since = kept[0]?.timestamp ?? since;
  }
  const sizes = kept.flatMap((d) => (d.value === undefined ? [] : [tickSize(d.value)]));
  return {
    v: 1,
    at: now,
    asset: a,
    since,
    deposits: kept.map((d) => d.timestamp),
    // Sizes only when every deposit has one, so the two lists always line up.
    ...(kept.length > 0 && sizes.length === kept.length ? { sizes } : {}),
  };
}

/**
 * One tick for several pools: the first asset's in full, the rest in `more`. The service
 * sends this to every subscriber.
 */
export function buildPoolTicks(
  deposits: readonly PoolDepositEvent[],
  assets: readonly string[],
  now: number,
): PoolTick {
  const [first, ...rest] = assets;
  const tick = buildPoolTick(deposits, first ?? "", now);
  const more = rest.map((a) => {
    const t = buildPoolTick(deposits, a, now, TICK_WINDOW_DAYS, TICK_MAX_EXTRA_DEPOSITS);
    return {
      asset: t.asset,
      since: t.since,
      deposits: t.deposits,
      ...(t.sizes ? { sizes: t.sizes } : {}),
    };
  });
  return more.length ? { ...tick, more } : tick;
}

/** The tick as seen by a watch of `asset`: its own pool's series, or null if it has none. */
export function tickFor(tick: PoolTick, asset: string): PoolTick | null {
  const a = asset.toLowerCase();
  if (tick.asset === a) return tick;
  const series = tick.more?.find((m) => m.asset === a);
  return series ? { v: 1, at: tick.at, ...series } : null;
}

/** The newest deposit in any of the tick's pools, in Unix seconds (0 when none). */
export function latestTickDeposit(tick: PoolTick): number {
  return Math.max(
    tick.deposits.at(-1) ?? 0,
    ...(tick.more ?? []).map((m) => m.deposits.at(-1) ?? 0),
  );
}

/** Rejects anything that isn't a well-formed tick, so a bad payload can't throw later. */
export function parsePoolTick(value: unknown): PoolTick | null {
  if (typeof value !== "object" || value === null) return null;
  const t = value as Record<string, unknown>;
  const num = (x: unknown) => typeof x === "number" && Number.isFinite(x) && x >= 0;
  if (t.v !== 1 || !num(t.at) || !num(t.since) || typeof t.asset !== "string") return null;
  if (!Array.isArray(t.deposits) || t.deposits.length > TICK_MAX_DEPOSITS * 2) return null;
  if (!t.deposits.every(num)) return null;
  // Sizes that don't line up with the deposits are dropped, not trusted.
  const sizesOf = (x: unknown, n: number) =>
    Array.isArray(x) && x.length === n && x.every(num) ? { sizes: x as number[] } : {};
  const more: PoolSeries[] = [];
  if (Array.isArray(t.more)) {
    for (const m of t.more.slice(0, 4) as unknown[]) {
      if (typeof m !== "object" || m === null) continue;
      const r = m as Record<string, unknown>;
      if (typeof r.asset !== "string" || !num(r.since) || !Array.isArray(r.deposits)) continue;
      if (r.deposits.length > TICK_MAX_DEPOSITS * 2 || !r.deposits.every(num)) continue;
      more.push({
        asset: r.asset.toLowerCase(),
        since: r.since as number,
        deposits: r.deposits as number[],
        ...sizesOf(r.sizes, r.deposits.length),
      });
    }
  }
  return {
    v: 1,
    at: t.at as number,
    since: t.since as number,
    asset: t.asset.toLowerCase(),
    deposits: t.deposits as number[],
    ...sizesOf(t.sizes, t.deposits.length),
    ...(more.length ? { more } : {}),
  };
}

export type WatchStatus = {
  watch: Watch;
  ready: boolean;
  laterDeposits: number;
  depositsNeeded: number;
  secondsNeeded: number;
};

/**
 * The gate for one watch, from a tick. A deposit older than the tick's window can't be
 * counted exactly; its deposit part is taken as met, since the app checks the real gate
 * again before it spends anything.
 */
/** Fast mode waits for nothing but the ASP. */
const FAST_RULE: GateRule = { minLaterDeposits: 0, minAgeSeconds: 0 };

export function evaluateWatch(
  watch: Watch,
  tick: PoolTick,
  now: number,
  rule: GateRule = waitRuleOf({ standardWait: watch.standard === true }),
): WatchStatus {
  const sameAsset = watch.asset.toLowerCase() === tick.asset;
  // The deposits large enough to count for this one, by the same rule the app applies.
  const counted = tick.deposits.filter(
    (_, i) => watch.size === undefined || !tick.sizes || (tick.sizes[i] ?? 0) >= watch.size,
  );
  const events = counted.map((timestamp) => ({ asset: tick.asset, timestamp }));
  let later = sameAsset ? countLaterDeposits(events, tick.asset, watch.depositedAt) : 0;
  // The user's own deposits are in the tick like anyone's; only those counted come off. A
  // count alone takes the earliest later deposits off, which can only make the wait longer.
  const mine = new Set(counted);
  const byCount = watch.ownLaterCount !== undefined;
  const own = byCount
    ? Math.max(0, Math.floor(watch.ownLaterCount ?? 0))
    : (watch.ownLater ?? []).filter(
        (ts) => ts > watch.depositedAt && ts >= tick.since && ts <= tick.at && mine.has(ts),
      ).length;
  later = Math.max(0, later - own);
  if (sameAsset && watch.depositedAt < tick.since) later = Math.max(later, rule.minLaterDeposits);
  const gate = evaluateGate(watch.depositedAt, later, now, watch.fast ? FAST_RULE : rule);
  // Once the gate is open, the transfer still waits its own random delay before it goes.
  let secondsNeeded = gate.secondsNeeded;
  if (sameAsset && gate.ready && !watch.fast && watch.releaseDelay) {
    const ownTimes = [...(watch.ownLater ?? [])];
    const after = counted.filter((ts) => ts > watch.depositedAt);
    const times = byCount
      ? after.slice(own)
      : after.filter((ts) => {
          const i = ownTimes.indexOf(ts);
          if (i < 0) return true;
          ownTimes.splice(i, 1);
          return false;
        });
    secondsNeeded = releaseWaitSeconds(watch.depositedAt, times, now, watch.releaseDelay, rule);
  }
  return {
    watch,
    ready: sameAsset && gate.ready && secondsNeeded === 0,
    laterDeposits: later,
    depositsNeeded: gate.depositsNeeded,
    secondsNeeded,
  };
}

export type NotificationText = {
  /** Replaces an earlier notification with the same tag instead of stacking. */
  tag: "underpass-ready" | "underpass-waiting";
  title: string;
  body: string;
  /** Where a tap opens. */
  url: string;
  /** A ready notification stays until tapped; a waiting one updates quietly. */
  urgent: boolean;
};

function hoursText(seconds: number): string {
  const h = Math.ceil(seconds / 3600);
  return h <= 1 ? "under an hour" : `${String(h)} h`;
}

/** One notification for all of a device's watches: the ready ones first. */
export function notificationFor(statuses: readonly WatchStatus[]): NotificationText | null {
  if (statuses.length === 0) return null;
  // Approved deposits first: their "ready" is certain.
  const ready = statuses
    .filter((s) => s.ready)
    .sort((a, b) => Number(Boolean(a.watch.inReview)) - Number(Boolean(b.watch.inReview)));
  if (ready.length > 0) {
    const first = ready[0] as WatchStatus;
    const exit = first.watch.kind === "exit";
    const more = ready.length > 1 ? ` ${String(ready.length - 1)} more ready too.` : "";
    // The device can't see the ASP's review; the pool part of the wait is all it knows.
    if (first.watch.inReview) {
      return {
        tag: "underpass-ready",
        title: "Your transfer may be ready",
        body: "The privacy wait is over. Open Underpass to check the ASP has approved it." + more,
        url: `/app/keep?dir=out&t=${encodeURIComponent(first.watch.id)}`,
        urgent: true,
      };
    }
    return {
      tag: "underpass-ready",
      title: exit ? "Ready to withdraw" : "Your transfer is ready to finish",
      body:
        (exit
          ? "Open Underpass to withdraw your BNB privately."
          : "Open Underpass and unlock to send your ZEC. Keep it open for a few minutes.") + more,
      url: exit ? "/app/exit" : `/app/keep?dir=out&t=${encodeURIComponent(first.watch.id)}`,
      urgent: true,
    };
  }
  // The closest to ready decides what the waiting notice says.
  const next = [...statuses].sort(
    (a, b) => a.depositsNeeded - b.depositsNeeded || a.secondsNeeded - b.secondsNeeded,
  )[0] as WatchStatus;
  const parts: string[] = [];
  if (next.depositsNeeded > 0) {
    const have = next.laterDeposits;
    parts.push(`${String(have)} of ${String(have + next.depositsNeeded)} later deposits`);
  }
  if (next.secondsNeeded > 0) parts.push(`${hoursText(next.secondsNeeded)} of the wait left`);
  return {
    tag: "underpass-waiting",
    title: "A transfer is waiting for the pool",
    body: `${parts.join(", ")}. We'll tell you when it's ready.`,
    url: "/app/activity",
    urgent: false,
  };
}
