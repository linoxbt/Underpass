import type { Config } from "@netlify/functions";
import { deleteSubscription, saveSubscription } from "../src/store";
import { parseSubscription, subscriptionKey } from "../src/subscription";

/**
 * Adds or removes a browser's push subscription. The body is only the subscription: no
 * wallet, transfer or deposit, so the service can't tell what a subscriber is waiting for.
 */
export default async (req: Request) => {
  const text = await req.text();
  if (text.length > 4096) return new Response("Too large", { status: 413 });
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return new Response("Expected JSON", { status: 400 });
  }
  const sub = parseSubscription(body);
  if (!sub) return new Response("Not a push subscription", { status: 400 });
  const key = await subscriptionKey(sub.endpoint);
  if (req.method === "DELETE") await deleteSubscription(key);
  else await saveSubscription(key, sub);
  return new Response(null, { status: 204 });
};

export const config: Config = {
  path: "/api/push/subscription",
  method: ["POST", "DELETE"],
  rateLimit: { windowLimit: 30, windowSize: 60, aggregateBy: ["ip", "domain"] },
};
