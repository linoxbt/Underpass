import { buildPoolTicks } from "@underpass/core";
import type { Config } from "../src/netlify";
import { loadDeposits, NATIVE_ASSET, PPUSDT_ASSET } from "../src/asp";
import { shouldBroadcast, stateAfter } from "../src/schedule";
import { sendTick } from "../src/send";
import {
  clearFailures,
  deleteSubscription,
  listSubscriptions,
  recordFailure,
  loadBroadcastState,
  saveBroadcastState,
  vapidKeys,
} from "../src/store";

/** How many pushes go out at once; a scheduled run has 30 seconds. */
const PARALLEL = 25;
/** Stop sending before the 30-second limit so the run ends cleanly; the next tick reaches the rest. */
const SEND_BUDGET_MS = 24_000;

/**
 * Every 15 minutes: read the pool's public deposits and, when there's a new deposit in any pool or
 * three hours have passed, push the same tick to every subscriber. Devices work out for
 * themselves whether one of their bridges is ready.
 */
export default async () => {
  const now = Math.floor(Date.now() / 1000);
  const deposits = await loadDeposits(AbortSignal.timeout(12_000));
  const assets = [NATIVE_ASSET, PPUSDT_ASSET].filter((a): a is string => Boolean(a));
  const tick = buildPoolTicks(deposits, assets, now);
  if (!shouldBroadcast(await loadBroadcastState(), tick)) {
    console.log("push-tick: nothing new");
    return;
  }
  // Save first: if the run is cut short, the next one must not resend the same tick.
  await saveBroadcastState(stateAfter(tick));
  const started = Date.now();
  const [subs, vapid] = await Promise.all([listSubscriptions(), vapidKeys()]);
  const counts = { sent: 0, gone: 0, failed: 0, skipped: 0 };
  for (let i = 0; i < subs.length; i += PARALLEL) {
    if (Date.now() - started > SEND_BUDGET_MS) {
      counts.skipped = subs.length - i;
      break;
    }
    await Promise.all(
      subs.slice(i, i + PARALLEL).map(async ({ key, sub }) => {
        const result = await sendTick(sub, tick, vapid);
        counts[result]++;
        if (result === "gone") await deleteSubscription(key);
        else if (result === "failed") await recordFailure(key, sub);
        else await clearFailures(key, sub);
      }),
    );
  }
  console.log("push-tick", { pools: 1 + (tick.more?.length ?? 0), ...counts });
};

// Every 15 minutes, UTC.
export const config: Config = { schedule: "*/15 * * * *" };
