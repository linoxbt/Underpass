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

/** Which push service a host belongs to, for the per-service share of the store. */
export type PushGroup = "fcm" | "mozilla" | "apple" | "windows";
const GROUP_OF: Record<string, PushGroup> = {
  "fcm.googleapis.com": "fcm",
  "updates.push.services.mozilla.com": "mozilla",
  "push.services.mozilla.com": "mozilla",
  "web.push.apple.com": "apple",
  "notify.windows.com": "windows",
};
export const PUSH_GROUPS: readonly PushGroup[] = ["fcm", "mozilla", "apple", "windows"];

export function pushGroup(endpoint: string): PushGroup | null {
  let h: string;
  try {
    h = new URL(endpoint).hostname.toLowerCase();
  } catch {
    return null;
  }
  const base = PUSH_HOSTS.find((p) => h === p || h.endsWith(`.${p}`));
  return base ? (GROUP_OF[base] ?? null) : null;
}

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
  if (typeof p256dh !== "string" || typeof auth !== "string") return null;
  if (!B64URL.test(p256dh) || !B64URL.test(auth)) return null;
  // p256dh is an uncompressed P-256 point (65 bytes starting 0x04); auth is 16 bytes.
  const point = Buffer.from(p256dh, "base64url");
  if (point.length !== 65 || point[0] !== 0x04) return null;
  if (Buffer.from(auth, "base64url").length !== 16) return null;
  return { endpoint: url.toString(), keys: { p256dh, auth } };
}

/**
 * Whether p256dh is a point on P-256. A key that isn't makes every send fail inside the
 * encryption step, so such a subscription would only ever cost the tick time.
 */
export async function isCurvePoint(p256dh: string): Promise<boolean> {
  try {
    await crypto.subtle.importKey(
      "raw",
      Buffer.from(p256dh, "base64url"),
      { name: "ECDH", namedCurve: "P-256" },
      false,
      [],
    );
    return true;
  } catch {
    return false;
  }
}

/** Two subscriptions are the same browser's when their keys match as well as the endpoint. */
export function sameKeys(a: PushSubscriptionJSON, b: PushSubscriptionJSON): boolean {
  return a.keys.p256dh === b.keys.p256dh && a.keys.auth === b.keys.auth;
}

/**
 * A stable key for a subscription that doesn't put its endpoint in a key name: the push
 * service's group, so the store can count each service's share from key names alone, and a
 * hash of the endpoint.
 */
export async function subscriptionKey(endpoint: string): Promise<string> {
  const group = pushGroup(endpoint);
  if (!group) throw new Error("Not a push service endpoint");
  return `subs/${group}/${await endpointHash(endpoint)}`;
}

/** The key subscriptions were saved under before keys named their push service. */
export async function legacySubscriptionKey(endpoint: string): Promise<string> {
  return `subs/${await endpointHash(endpoint)}`;
}

async function endpointHash(endpoint: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(endpoint));
  return Buffer.from(digest).toString("hex");
}

/** The push group a stored key names, or null for a legacy key. */
export function groupOfKey(key: string): PushGroup | null {
  const part = key.split("/")[1];
  return (PUSH_GROUPS as readonly string[]).includes(part ?? "") ? (part as PushGroup) : null;
}
