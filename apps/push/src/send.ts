import type { PoolTick } from "@underpass/core";
import { sendNotification, WebPushError } from "web-push";
import type { PushSubscriptionJSON } from "./subscription";

/** The site's own address, as the VAPID subject: push services contact it about abuse. */
export const VAPID_SUBJECT = "https://underpass.linoxbt.tech";

export type SendResult = "sent" | "gone" | "failed";

const GONE = [400, 403, 404, 410, 413];

/** The payload of the test push a new subscription gets; the worker says notifications are on. */
export const HELLO_PAYLOAD = JSON.stringify({ hello: true });

/**
 * Sends a new subscription one test push before it is stored, so the list holds only
 * subscriptions a push service accepts. Made-up endpoints and keys fail here.
 */
export async function sendHello(
  sub: PushSubscriptionJSON,
  vapid: { publicKey: string; privateKey: string },
): Promise<SendResult> {
  try {
    await sendNotification(sub, HELLO_PAYLOAD, {
      vapidDetails: { subject: VAPID_SUBJECT, ...vapid },
      TTL: 600,
      urgency: "normal",
      timeout: 8000,
    });
    return "sent";
  } catch (e) {
    if (e instanceof WebPushError && GONE.includes(e.statusCode)) return "gone";
    return "failed";
  }
}

/**
 * Sends one tick. "gone" means the subscription can never work again: the browser dropped
 * it (404, 410), or the push service refuses it outright (400 malformed, 403 signed with
 * another key, 413). Anything else may pass, so the caller counts it and retries next tick.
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
    if (e instanceof WebPushError && GONE.includes(e.statusCode)) return "gone";
    return "failed";
  }
}
