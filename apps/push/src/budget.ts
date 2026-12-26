import { getStore } from "@netlify/blobs";

/**
 * A site-wide daily request budget per proxied endpoint. The proxies refuse other sites'
 * pages, but a script can send the same browser headers, so the per-IP rate limit is not the
 * whole bound: someone with many IPs could spend Underpass's 1Click partner key, or LI.FI's
 * patience, on their own traffic. Past these caps an endpoint answers 429 until UTC midnight.
 *
 * The counter is one blob per endpoint per UTC day, read and written back on each request.
 * Blobs have no atomic increment, so two requests at the same moment can both count as one:
 * the cap is approximate, never stricter than written. If the store can't be reached the
 * request goes through: the budget bounds abuse, it must not take the app down.
 */

/** Requests a day, site-wide. Several times what a busy day of real transfers sends. */
export const DAILY_BUDGET = {
  "1click-quote": 12_000,
  "1click-status": 90_000,
  "1click-deposit-submit": 3_000,
  "1click-generate-intent": 6_000,
  "1click-submit-intent": 6_000,
  "1click-auth": 3_000,
  "1click-balances": 10_000,
  "lifi-quote": 2_000,
  "lifi-status": 6_000,
} as const;

export type BudgetName = keyof typeof DAILY_BUDGET;

/** Where counts are kept: a Netlify Blobs store in production, a map in tests. */
export type CounterStore = {
  get(key: string): Promise<number | null>;
  set(key: string, value: number): Promise<void>;
};

/** Returns true while `name` has budget left today, and counts this request. */
export type Spend = (name: BudgetName) => Promise<boolean>;

export function utcDay(now: number): string {
  return new Date(now).toISOString().slice(0, 10);
}

export function budgetKey(name: BudgetName, now: number): string {
  return `budget/${utcDay(now)}/${name}`;
}

/**
 * A spender over `store`. An instance that has seen a budget spent remembers it for the rest
 * of that day, so a flood past the cap costs no further reads.
 */
export function makeSpend(
  store: () => CounterStore,
  opts: { now?: () => number; budget?: Partial<Record<BudgetName, number>> } = {},
): Spend {
  const spent = new Set<string>();
  return async (name) => {
    const now = (opts.now ?? Date.now)();
    const key = budgetKey(name, now);
    if (spent.has(key)) return false;
    const cap = opts.budget?.[name] ?? DAILY_BUDGET[name];
    try {
      const s = store();
      const used = (await s.get(key)) ?? 0;
      if (used >= cap) {
        spent.add(key);
        return false;
      }
      await s.set(key, used + 1);
      return true;
    } catch (e) {
      console.log("budget: store unavailable, letting the request through", String(e));
      return true;
    }
  };
}

/** The production counter store. */
export function blobCounters(): CounterStore {
  const s = getStore({ name: "underpass-limits", consistency: "strong" });
  return {
    async get(key) {
      const v = (await s.get(key, { type: "json" })) as unknown;
      return typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null;
    },
    async set(key, value) {
      await s.setJSON(key, value);
    },
  };
}

/** One spender per function instance, shared by its requests. */
let shared: Spend | undefined;
export function siteBudget(): Spend {
  shared ??= makeSpend(blobCounters);
  return shared;
}
