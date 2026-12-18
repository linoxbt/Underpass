import type { PoolTick } from "@underpass/core";

/** What the last broadcast sent, so the tick only pushes when there's something new. */
export type BroadcastState = {
  /** Unix seconds of the newest deposit in the last tick sent. */
  latestDeposit: number;
  /** Deposits in the last tick sent. */
  count: number;
  /** Unix seconds the last tick was sent. */
  sentAt: number;
};

/**
 * Even with no new deposit, a bridge can become ready when its 24 hours pass. A tick every
 * few hours lets devices notice that without the service knowing when anyone deposited.
 */
export const HEARTBEAT_SECONDS = 3 * 3600;

export function shouldBroadcast(prev: BroadcastState | null, tick: PoolTick): boolean {
  if (!prev) return true;
  const latest = tick.deposits.at(-1) ?? 0;
  if (latest > prev.latestDeposit) return true;
  return tick.at - prev.sentAt >= HEARTBEAT_SECONDS;
}

export function stateAfter(tick: PoolTick): BroadcastState {
  return {
    latestDeposit: tick.deposits.at(-1) ?? 0,
    count: tick.deposits.length,
    sentAt: tick.at,
  };
}
