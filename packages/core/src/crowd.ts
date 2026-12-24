import { estimateGateWait, evaluateGate, type GateRule, type PoolDepositEvent } from "./gate";
import { ANONYMITY_GATE_DEFAULTS } from "./pool";

/**
 * How big the crowd is for one amount, and how long that amount waits.
 *
 * Privacy Pools v2 has no fixed denominations, so the crowd depends on the amount: only a
 * deposit at least as large could have paid a withdrawal, and one of exactly the same size is
 * the hardest to tell apart. The counts go to the browser whole and the amount is looked up
 * there, so no request ever says how much someone is about to move.
 */

/** How many deposits there are of each size, as [value in base units, deposits]. */
export type SizeCounts = [value: string, deposits: number][];

export type PoolSizes = {
  /** Every deposit of the last {@link SIZE_WINDOW_DAYS} days: sets how fast a crowd forms. */
  month: SizeCounts;
  /**
   * Every deposit whose owner has not publicly taken it back. Some have been withdrawn in
   * private; nobody can tell which, so they all still count as possible sources.
   */
  open: SizeCounts;
};

export const SIZE_WINDOW_DAYS = 30;
/** Newest deposits counted. Dropping the oldest can only make the crowd look smaller. */
export const SIZE_MAX_DEPOSITS = 2_000;

function countSizes(deposits: readonly PoolDepositEvent[]): SizeCounts {
  const by = new Map<string, number>();
  for (const d of deposits) {
    if (d.value === undefined) continue;
    const k = d.value.toString();
    by.set(k, (by.get(k) ?? 0) + 1);
  }
  return [...by].sort(([a], [b]) => (BigInt(a) < BigInt(b) ? -1 : 1));
}

/** One asset's deposits by size, from the pool's public events. */
export function poolSizes(
  deposits: readonly PoolDepositEvent[],
  asset: string,
  now: number,
): PoolSizes {
  const a = asset.toLowerCase();
  const since = now - SIZE_WINDOW_DAYS * 86_400;
  const open = deposits
    .filter((d) => d.asset.toLowerCase() === a && !d.exited)
    .sort((x, y) => y.timestamp - x.timestamp)
    .slice(0, SIZE_MAX_DEPOSITS);
  return { month: countSizes(open.filter((d) => d.timestamp > since)), open: countSizes(open) };
}

const total = (sizes: SizeCounts, keep: (v: bigint) => boolean) =>
  sizes.reduce((n, [v, c]) => (keep(BigInt(v)) ? n + c : n), 0);

/** The deposits an amount hides among today: those large enough, and those of the same size. */
export function crowdFor(sizes: PoolSizes, value: bigint): { enough: number; same: number } {
  return {
    enough: total(sizes.open, (v) => v >= value),
    same: total(sizes.open, (v) => v === value),
  };
}

/**
 * Seconds a deposit of `value` made now likely waits, at the rate deposits at least that
 * large have come in; null when none has and no estimate is honest. This is the rule the
 * withdrawal itself follows, so a large amount shows its real, longer wait.
 */
export function waitFor(
  sizes: PoolSizes,
  value: bigint,
  rule: GateRule = ANONYMITY_GATE_DEFAULTS,
): number | null {
  const rate = total(sizes.month, (v) => v >= value) / SIZE_WINDOW_DAYS;
  return estimateGateWait(evaluateGate(0, 0, 0, rule), rate);
}

/** Fewer open deposits of the same size than this, and the amount stands out. */
export const RARE_SIZE = 10;

/** The amount among `options` that most open deposits share, or null when none is shared. */
export function commonestSize(sizes: PoolSizes, options: readonly bigint[]): bigint | null {
  let best: { value: bigint; same: number } | null = null;
  for (const value of options) {
    const { same } = crowdFor(sizes, value);
    if (same > 0 && (!best || same > best.same)) best = { value, same };
  }
  return best?.value ?? null;
}

/** Reads the counts the server sent, or null when they aren't well formed. */
export function parsePoolSizes(v: unknown): PoolSizes | null {
  const list = (x: unknown): SizeCounts | null => {
    if (!Array.isArray(x) || x.length > SIZE_MAX_DEPOSITS) return null;
    const out: SizeCounts = [];
    for (const row of x as unknown[]) {
      if (!Array.isArray(row)) return null;
      const [value, n] = row as unknown[];
      if (typeof value !== "string" || !/^\d{1,40}$/.test(value)) return null;
      if (typeof n !== "number" || !Number.isInteger(n) || n < 1) return null;
      out.push([value, n]);
    }
    return out;
  };
  const s = v as { month?: unknown; open?: unknown } | null | undefined;
  const month = list(s?.month);
  const open = list(s?.open);
  return month && open ? { month, open } : null;
}
