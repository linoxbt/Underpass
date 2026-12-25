import type { Transfer } from "@underpass/core";
import { groupAttention, listed } from "./split-view";

/** Steps of a Bring back whose ZEC has been paid and whose BNB is not withdrawable yet. */
const COMING_BACK: readonly string[] = [
  "swapping",
  "holding",
  "received",
  "depositing",
  "awaiting_asp",
  "rejected",
];

/** Money that is neither in a wallet nor delivered, by where it is, in wei. */
export type Holdings = {
  /** Keep transfers paid in and not delivered yet. */
  toZcash: { bnb: bigint; usdt: bigint; count: number };
  /** Bring back transfers whose BNB is still on its way into the pool. */
  toPool: { bnb: bigint; count: number };
  /** Notes in the pool, there to withdraw. */
  pool: { bnb: bigint; count: number };
  /** Open Pockets. Their ZEC is read from the private shard, so only the count is known here. */
  pockets: number;
};

/** Adds up this device's transfers. A payment to other people is not counted as yours. */
export function holdings(all: readonly Transfer[]): Holdings {
  const h: Holdings = {
    toZcash: { bnb: 0n, usdt: 0n, count: 0 },
    toPool: { bnb: 0n, count: 0 },
    pool: { bnb: 0n, count: 0 },
    pockets: 0,
  };
  for (const t of all) {
    if (t.direction !== "in") continue;
    if (t.facts.pocket) {
      if (t.step === "pocket") h.pockets++;
      continue;
    }
    if (t.facts.group) continue;
    const step = t.step === "failed" ? t.resumeStep : t.step;
    const wei = BigInt(t.facts.noteValue ?? "0");
    if (step === "in_pool" || step === "exiting") {
      // A withdrawal already seen on chain has left, even before its step catches up.
      if (t.facts.exitedAt !== undefined || t.facts.exitTx) continue;
      h.pool.bnb += wei;
      h.pool.count++;
    } else if (step && COMING_BACK.includes(step)) {
      h.toPool.bnb += wei;
      h.toPool.count++;
    }
  }
  for (const t of listed(all)) {
    if (t.direction !== "out" || t.step === "draft") continue;
    // A part that waits for the user is listed beside its split, which already counts it.
    if (t.facts.splitOf && all.some((p) => p.id === t.facts.splitOf)) continue;
    if (groupAttention(t, all) === "done") continue;
    const wei = BigInt(t.facts.amountIn ?? "0");
    if (t.facts.payToken === "USDT") h.toZcash.usdt += wei;
    else h.toZcash.bnb += wei;
    h.toZcash.count++;
  }
  return h;
}
