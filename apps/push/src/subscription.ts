/**
 * Push subscriptions as browsers hand them over. The endpoint is called by the tick, so it
 * must be a real push service: anything else would let a caller make Underpass's function
 * send requests to a host of their choosing.
 */

/** The push services browsers use: Chrome and Edge, Firefox, Safari, legacy Edge. */
const PUSH_HOSTS = [
  "fcm.googleapis.com",
  "updates.push.services.mozilla.com",
  "push.services.mozilla.com",
  "web.push.apple.com",
  "notify.windows.com",
];

export type PushSubscriptionJSON = {
  endpoint: string;
  keys: { p256dh: string; auth: string };
};

const B64URL = /^[A-Za-z0-9_-]+={0,2}$/;

export function isPushHost(host: string): boolean {
  const h = host.toLowerCase();
  return PUSH_HOSTS.some((p) => h === p || h.endsWith(`.${p}`));
}

/** The subscription, cleaned to the fields Web Push needs, or null if it isn't valid. */
export function parseSubscription(value: unknown): PushSubscriptionJSON | null {
  if (typeof value !== "object" || value === null) return null;
  const v = value as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } };
  if (typeof v.endpoint !== "string" || v.endpoint.length > 1024) return null;
  let url: URL;
  try {
    url = new URL(v.endpoint);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
  if (!isPushHost(url.hostname)) return null;
  const { p256dh, auth } = v.keys ?? {};
  // p256dh is an uncompressed P-256 point (65 bytes, 87 chars); auth is 16 bytes (22 chars).
  if (typeof p256dh !== "string" || p256dh.length < 80 || p256dh.length > 100) return null;
  if (typeof auth !== "string" || auth.length < 16 || auth.length > 32) return null;
  if (!B64URL.test(p256dh) || !B64URL.test(auth)) return null;
  return { endpoint: url.toString(), keys: { p256dh, auth } };
}

/** A stable key for a subscription that doesn't put its endpoint in a key name. */
export async function subscriptionKey(endpoint: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(endpoint));
  return `subs/${Buffer.from(digest).toString("hex")}`;
}
