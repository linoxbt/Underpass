import type { Config } from "../src/netlify";
import { sendHello } from "../src/send";
import { deleteOwnSubscription, hasSubscription, saveSubscription, vapidKeys } from "../src/store";
import { crossSite } from "../src/origin";
import { isCurvePoint, parseSubscription, subscriptionKey } from "../src/subscription";

const MAX_BODY = 4096;

/**
 * Adds or removes a browser's push subscription. The body is only the subscription: no
 * wallet, transfer or deposit, so the service can't tell what a subscriber is waiting for.
 * Removing or replacing one needs its keys, which only the subscribing browser holds.
 */
export default async (req: Request) => {
  // Only Underpass's own pages subscribe, and only as JSON: a page elsewhere can't fill the
  // store with real subscriptions from its visitors' browsers.
  if (crossSite(req, new URL(req.url))) return new Response("Not allowed", { status: 403 });
  if (!(req.headers.get("content-type") ?? "").startsWith("application/json"))
    return new Response("Expected JSON", { status: 415 });
  const declared = Number(req.headers.get("content-length") ?? "0");
  if (declared > MAX_BODY) return new Response("Too large", { status: 413 });
  const text = await req.text();
  if (text.length > MAX_BODY) return new Response("Too large", { status: 413 });
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return new Response("Expected JSON", { status: 400 });
  }
  const sub = parseSubscription(body);
  if (!sub || !(await isCurvePoint(sub.keys.p256dh))) {
    return new Response("Not a push subscription", { status: 400 });
  }
  const key = await subscriptionKey(sub.endpoint);
  if (req.method === "DELETE") {
    const r = await deleteOwnSubscription(key, sub);
    return new Response(null, { status: r === "conflict" ? 403 : 204 });
  }
  // A new subscription gets one test push first; one the push service refuses isn't stored.
  if (!(await hasSubscription(key))) {
    const hello = await sendHello(sub, await vapidKeys());
    if (hello === "gone") return new Response("The push service refused it", { status: 400 });
    if (hello === "failed") return new Response("Push service unreachable", { status: 502 });
  }
  const r = await saveSubscription(key, sub);
  if (r === "conflict") return new Response("Subscription exists", { status: 409 });
  if (r === "full") return new Response("Notifications are full right now", { status: 503 });
  return new Response(null, { status: 204 });
};

export const config: Config = {
  path: "/api/push/subscription",
  method: ["POST", "DELETE"],
  // A browser subscribes once and renews at most daily, so a few a minute is plenty.
  rateLimit: { windowLimit: 6, windowSize: 60, aggregateBy: ["ip", "domain"] },
};
