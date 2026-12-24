/**
 * How much timing alone gives away, measured on a pool's real deposits. For each deposit, imagine
 * its owner withdraws a fixed time later: the deposits that came in between are everyone a watcher
 * could not rule out by timing. With none, the withdrawal pairs with its deposit on sight.
 */
export type TimedDeposit = { timestamp: number; value?: bigint | undefined };

export type TimingWindow = {
  label: string;
  /** How long after the deposit the withdrawal comes, in seconds. */
  seconds: number;
};

export type TimingRow = {
  label: string;
  /** Deposits measured: those old enough for the window to have closed. */
  considered: number;
  /** Of those, how many had no other deposit come in before the withdrawal. */
  alone: number;
  /** Median number of other deposits in between. */
  median: number;
  /** The same two counts, counting only deposits of the same size (within 1%). */
  aloneSameSize: number;
  medianSameSize: number;
  /** The rule's row only: median time from deposit to the first moment the rule allows. */
  medianWaitSeconds?: number;
};

export type TimingRule = { minLaterDeposits: number; minAgeSeconds: number };

function median(xs: number[]): number {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? (s[m] ?? 0) : ((s[m - 1] ?? 0) + (s[m] ?? 0)) / 2;
}

/** Same size: both values known and within 1% of each other. */
function sameSize(a: TimedDeposit, b: TimedDeposit): boolean {
  if (a.value === undefined || b.value === undefined) return false;
  const hi = a.value > b.value ? a.value : b.value;
  const lo = a.value > b.value ? b.value : a.value;
  return (hi - lo) * 100n <= hi;
}

/**
 * Rows for fixed windows, then one for the rule (wait for `minLaterDeposits` later deposits and
 * `minAgeSeconds`). Only deposits made in the last `sinceSeconds` before `now` are measured.
 */
export function timingExposure(
  deposits: TimedDeposit[],
  now: number,
  windows: TimingWindow[],
  rule: TimingRule & { label: string },
  sinceSeconds: number,
): TimingRow[] {
  const all = [...deposits].sort((a, b) => a.timestamp - b.timestamp);
  const measured = all.filter((d) => d.timestamp > now - sinceSeconds && d.timestamp <= now);

  const row = (label: string, ends: (d: TimedDeposit, i: number) => number | null): TimingRow => {
    const any: number[] = [];
    const same: number[] = [];
    const waits: number[] = [];
    for (const d of measured) {
      const i = all.indexOf(d);
      const end = ends(d, i);
      if (end === null || end > now) continue;
      const between = all.slice(i + 1).filter((o) => o.timestamp <= end);
      any.push(between.length);
      same.push(between.filter((o) => sameSize(o, d)).length);
      waits.push(end - d.timestamp);
    }
    return {
      label,
      considered: any.length,
      alone: any.filter((n) => n === 0).length,
      median: median(any),
      aloneSameSize: same.filter((n) => n === 0).length,
      medianSameSize: median(same),
      ...(label === rule.label ? { medianWaitSeconds: median(waits) } : {}),
    };
  };

  return [
    ...windows.map((w) => row(w.label, (d) => d.timestamp + w.seconds)),
    row(rule.label, (d, i) => {
      const nth = all[i + rule.minLaterDeposits];
      if (!nth) return null;
      return Math.max(nth.timestamp, d.timestamp + rule.minAgeSeconds);
    }),
  ];
}
