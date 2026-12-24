import {
  countLaterDeposits,
  evaluateGate,
  releaseWaitSeconds,
  type GateRule,
  type PoolDepositEvent,
} from "./gate";
import { ANONYMITY_GATE_DEFAULTS } from "./pool";

/**
 * Ready notifications without a server that knows whose deposit is whose.
 *
 * The push service broadcasts the same public "pool tick" to every subscriber: the times of
 * recent deposits of one asset, as the ASP publishes them. Each browser keeps its own watches
 * (a transfer id and its deposit's time) and decides on the device whether one is ready. The
 * service never receives a watch, so it can't tell which deposit, if any, a subscriber made.
 */

/** Push payloads are capped near 4 KB by the push services; this keeps a tick well under. */
export const TICK_MAX_DEPOSITS = 250;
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
   * The same for the other pools (ppUSDT), in one push so each device shows one notification.
   * Older workers ignore it and read only the first pool.
   */
  more?: PoolSeries[];
};

/** One pool's recent deposit times within a tick. */
export type PoolSeries = { asset: string; since: number; deposits: number[] };

/** Fewer deposits for the extra pools, so the whole tick stays under the push size cap. */
export const TICK_MAX_EXTRA_DEPOSITS = 60;

/** What waits on the gate: a bridge out's payout, or a bridge in's private exit. */
export type WatchKind = "bridge-out" | "exit";

/** Kept only on the device. No amounts, keys or addresses. */
export type Watch = {
  id: string;
  kind: WatchKind;
  asset: string;
  /** Unix seconds of the deposit's block. */
  depositedAt: number;
  /** The ASP hadn't approved the deposit when the watch was saved. */
  inReview?: boolean;
  /**
   * Unix seconds of the user's own later deposits of `asset`. The gate doesn't count them,
   * since they hide nothing from the user, so the device takes them off the tick's count.
   */
  ownLater?: number[];
  /** The user chose to go once the ASP approves, so only the review is waited on. */
  fast?: boolean;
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
  let times = deposits
    // A deposit a ragequit has named hides no one, so the tick leaves it out.
    .filter((d) => d.asset.toLowerCase() === a && d.timestamp >= since && d.exited !== true)
    .map((d) => d.timestamp)
    .sort((x, y) => x - y);
  if (times.length > max) {
    times = times.slice(times.length - max);
    since = times[0] ?? since;
  }
  return { v: 1, at: now, asset: a, since, deposits: times };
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
    return { asset: t.asset, since: t.since, deposits: t.deposits };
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
      });
    }
  }
  return {
    v: 1,
    at: t.at as number,
    since: t.since as number,
    asset: t.asset.toLowerCase(),
    deposits: t.deposits as number[],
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
  rule: GateRule = ANONYMITY_GATE_DEFAULTS,
): WatchStatus {
  const sameAsset = watch.asset.toLowerCase() === tick.asset;
  const events = tick.deposits.map((timestamp) => ({ asset: tick.asset, timestamp }));
  let later = sameAsset ? countLaterDeposits(events, tick.asset, watch.depositedAt) : 0;
  // The user's own deposits are in the tick like anyone's; only those it lists come off.
  const own = (watch.ownLater ?? []).filter(
    (ts) => ts > watch.depositedAt && ts >= tick.since && ts <= tick.at,
  ).length;
  later = Math.max(0, later - own);
  if (sameAsset && watch.depositedAt < tick.since) later = Math.max(later, rule.minLaterDeposits);
  const gate = evaluateGate(watch.depositedAt, later, now, watch.fast ? FAST_RULE : rule);
  // Once the gate is open, the transfer still waits its own random delay before it goes.
  let secondsNeeded = gate.secondsNeeded;
  if (sameAsset && gate.ready && !watch.fast && watch.releaseDelay) {
    const ownTimes = [...(watch.ownLater ?? [])];
    const times = tick.deposits.filter((ts) => {
      if (ts <= watch.depositedAt) return false;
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
