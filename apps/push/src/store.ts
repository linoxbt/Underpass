import { getStore } from "@netlify/blobs";
import { generateVAPIDKeys } from "web-push";
import type { BroadcastState } from "./schedule";
import { sameKeys, type PushSubscriptionJSON } from "./subscription";

/**
 * One site-wide store. It holds push subscriptions (a push service URL and its keys, nothing
 * about anyone's transfers), the VAPID key pair and what the last broadcast sent.
 */
const store = () => getStore({ name: "underpass-push", consistency: "strong" });

type Vapid = { publicKey: string; privateKey: string };

/** The VAPID keys, made on first use so no private key passes through config or a person. */
export async function vapidKeys(): Promise<Vapid> {
  const s = store();
  const existing = (await s.get("config/vapid", { type: "json" })) as Vapid | null;
  if (existing) return existing;
  const fresh = generateVAPIDKeys();
  // Two first calls at once could each write a key. Reading back after writing makes every
  // caller use whichever write landed last, and strong consistency makes that read current.
  await s.setJSON("config/vapid", fresh);
  return ((await s.get("config/vapid", { type: "json" })) as Vapid | null) ?? fresh;
}

export type StoredSubscription = PushSubscriptionJSON & {
  createdAt: number;
  /** Sends in a row that failed for a reason other than the browser dropping it. */
  failures?: number;
};

/** The most subscriptions kept: a tick must reach them all within one scheduled run. */
export const MAX_SUBSCRIPTIONS = 5_000;
/** Failed sends in a row before a subscription is dropped (about a day of ticks). */
export const MAX_FAILURES = 8;

export type SaveResult = "saved" | "unchanged" | "conflict" | "full";

/**
 * Saves a subscription. The same endpoint with other keys is refused: only the browser that
 * holds the endpoint's keys may replace it.
 */
export async function saveSubscription(
  key: string,
  sub: PushSubscriptionJSON,
): Promise<SaveResult> {
  const s = store();
  const existing = (await s.get(key, { type: "json" })) as StoredSubscription | null;
  if (existing) return sameKeys(existing, sub) ? "unchanged" : "conflict";
  const { blobs } = await s.list({ prefix: "subs/" });
  if (blobs.length >= MAX_SUBSCRIPTIONS) return "full";
  const value: StoredSubscription = { ...sub, createdAt: Date.now() };
  await s.setJSON(key, value);
  return "saved";
}

/** Deletes a subscription, but only for a caller that sent its keys. */
export async function deleteOwnSubscription(key: string, sub: PushSubscriptionJSON) {
  const s = store();
  const existing = (await s.get(key, { type: "json" })) as StoredSubscription | null;
  if (!existing) return "missing";
  if (!sameKeys(existing, sub)) return "conflict";
  await s.delete(key);
  return "deleted";
}

export async function deleteSubscription(key: string): Promise<void> {
  await store().delete(key);
}

/** Counts a failed send, dropping the subscription once it has failed too often in a row. */
export async function recordFailure(key: string, sub: StoredSubscription): Promise<void> {
  const failures = (sub.failures ?? 0) + 1;
  if (failures >= MAX_FAILURES) await deleteSubscription(key);
  else await store().setJSON(key, { ...sub, failures });
}

export async function clearFailures(key: string, sub: StoredSubscription): Promise<void> {
  if (sub.failures) await store().setJSON(key, { ...sub, failures: 0 });
}

/** Every subscription, read a batch at a time. */
export async function listSubscriptions(): Promise<{ key: string; sub: StoredSubscription }[]> {
  const s = store();
  const { blobs } = await s.list({ prefix: "subs/" });
  const out: { key: string; sub: StoredSubscription }[] = [];
  for (let i = 0; i < blobs.length; i += 50) {
    const batch = await Promise.all(
      blobs.slice(i, i + 50).map(async (b) => ({
        key: b.key,
        sub: (await s.get(b.key, { type: "json" })) as StoredSubscription | null,
      })),
    );
    for (const { key, sub } of batch) if (sub) out.push({ key, sub });
  }
  return out;
}

export async function loadBroadcastState(): Promise<BroadcastState | null> {
  return (await store().get("state/broadcast", { type: "json" })) as BroadcastState | null;
}

export async function saveBroadcastState(state: BroadcastState): Promise<void> {
  await store().setJSON("state/broadcast", state);
}
