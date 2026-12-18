import { buildPoolTick } from "@underpass/core";
import type { Config } from "../src/netlify";
import { loadDeposits, NATIVE_ASSET } from "../src/asp";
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

/**
 * Every 15 minutes: read the pool's public deposits and, when there's a new BNB deposit or
 * three hours have passed, push the same tick to every subscriber. Devices work out for
 * themselves whether one of their bridges is ready.
 */
export default async () => {
  const now = Math.floor(Date.now() / 1000);
  const deposits = await loadDeposits(AbortSignal.timeout(12_000));
  const tick = buildPoolTick(deposits, NATIVE_ASSET, now);
  if (!shouldBroadcast(await loadBroadcastState(), tick)) {
    console.log("push-tick: nothing new");
    return;
  }
  const [subs, vapid] = await Promise.all([listSubscriptions(), vapidKeys()]);
  const counts = { sent: 0, gone: 0, failed: 0 };
  for (let i = 0; i < subs.length; i += PARALLEL) {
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
  await saveBroadcastState(stateAfter(tick));
  console.log("push-tick", { deposits: tick.deposits.length, ...counts });
};

// Every 15 minutes, UTC.
export const config: Config = { schedule: "*/15 * * * *" };
