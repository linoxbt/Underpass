import type { PoolTick } from "@underpass/core";
import { sendNotification, WebPushError } from "web-push";
import type { PushSubscriptionJSON } from "./subscription";

/** The site's own address, as the VAPID subject: push services contact it about abuse. */
export const VAPID_SUBJECT = "https://underpass.linoxbt.tech";

export type SendResult = "sent" | "gone" | "failed";

/**
 * Sends one tick. 404 and 410 mean the browser dropped the subscription, so the caller
 * deletes it; any other failure keeps it for the next tick.
 */
export async function sendTick(
  sub: PushSubscriptionJSON,
  tick: PoolTick,
  vapid: { publicKey: string; privateKey: string },
): Promise<SendResult> {
  try {
    await sendNotification(sub, JSON.stringify(tick), {
      vapidDetails: { subject: VAPID_SUBJECT, ...vapid },
      // A tick is stale once a newer one exists; don't let a push service deliver it days late.
      TTL: 6 * 3600,
      urgency: "normal",
      timeout: 8000,
    });
    return "sent";
  } catch (e) {
    if (e instanceof WebPushError && (e.statusCode === 404 || e.statusCode === 410)) return "gone";
    return "failed";
  }
}
