import type { Config } from "../src/netlify";
import { secured, text } from "../src/http";
import { sendHello } from "../src/send";
import {
  admitNewSubscription,
  deleteOwnSubscription,
  hasSubscription,
  saveSubscription,
  vapidKeys,
} from "../src/store";
import { crossSite } from "../src/origin";
import { isCurvePoint, parseSubscription } from "../src/subscription";

const MAX_BODY = 4096;

/**
 * Adds or removes a browser's push subscription. The body is only the subscription: no
 * wallet, transfer or deposit, so the service can't tell what a subscriber is waiting for.
 * Removing or replacing one needs its keys, which only the subscribing browser holds.
 */
export default secured(async (req: Request) => {
  // Only Underpass's own pages subscribe, and only as JSON: a page elsewhere can't fill the
  // store with real subscriptions from its visitors' browsers.
  if (crossSite(req, new URL(req.url))) return text("Not allowed", 403);
  if (!(req.headers.get("content-type") ?? "").startsWith("application/json"))
    return text("Expected JSON", 415);
  const declared = Number(req.headers.get("content-length") ?? "0");
  if (declared > MAX_BODY) return text("Too large", 413);
  const body = await req.text();
  if (body.length > MAX_BODY) return text("Too large", 413);
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return text("Expected JSON", 400);
  }
  const sub = parseSubscription(parsed);
  if (!sub || !(await isCurvePoint(sub.keys.p256dh))) {
    return text("Not a push subscription", 400);
  }
  if (req.method === "DELETE") {
    const r = await deleteOwnSubscription(sub);
    return new Response(null, { status: r === "conflict" ? 403 : 204 });
  }
  // A new subscription counts against the site's hourly allowance and gets one test push
  // first; one the push service refuses isn't stored. Renewals skip both.
  if (!(await hasSubscription(sub.endpoint))) {
    if (!(await admitNewSubscription())) {
      return text("Too many new subscriptions right now; try again in an hour", 429);
    }
    const hello = await sendHello(sub, await vapidKeys());
    if (hello === "gone") return text("The push service refused it", 400);
    if (hello === "failed") return text("Push service unreachable", 502);
  }
  const r = await saveSubscription(sub);
  if (r === "conflict") return text("Subscription exists", 409);
  if (r === "full") return text("Notifications are full right now", 503);
  return new Response(null, { status: 204 });
});

export const config: Config = {
  path: "/api/push/subscription",
  method: ["POST", "DELETE"],
  // A browser subscribes once and renews about daily, so a few a minute is plenty.
  rateLimit: { windowLimit: 6, windowSize: 60, aggregateBy: ["ip", "domain"] },
};
