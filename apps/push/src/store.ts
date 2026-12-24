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
  /** When the browser last registered it again. The app does so daily while it has a watch. */
  seenAt?: number;
  /** Sends in a row that failed for a reason other than the browser dropping it. */
  failures?: number;
};

/**
 * A subscription its browser hasn't renewed in 30 days is dropped. The app renews it, at most
 * once a day, whenever it opens with a transfer still waiting, so only a device that left (or
 * never came back to a wait that long) loses it. Without this the store fills with such
 * devices and refuses new ones.
 */
export const STALE_MS = 30 * 24 * 60 * 60 * 1000;

export function isStale(sub: StoredSubscription, now: number): boolean {
  return now - (sub.seenAt ?? sub.createdAt) > STALE_MS;
}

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
  if (existing) {
    if (!sameKeys(existing, sub)) return "conflict";
    await s.setJSON(key, { ...existing, seenAt: Date.now() });
    return "unchanged";
  }
  const { blobs } = await s.list({ prefix: "subs/" });
  if (blobs.length >= MAX_SUBSCRIPTIONS) return "full";
  const value: StoredSubscription = { ...sub, createdAt: Date.now() };
  await s.setJSON(key, value);
  return "saved";
}

export async function hasSubscription(key: string): Promise<boolean> {
  return (await store().get(key, { type: "json" })) !== null;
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

/**
 * Where the next tick starts in the subscription list. A run that runs out of time leaves the
 * rest for the next tick, which starts there, so no subscriber is always last.
 */
export async function loadSendCursor(): Promise<number> {
  const v = (await store().get("state/cursor", { type: "json" })) as number | null;
  return typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : 0;
}

export async function saveSendCursor(cursor: number): Promise<void> {
  await store().setJSON("state/cursor", cursor);
}

/** The list rotated to start at `cursor` (wrapped to its length). */
export function fromCursor<T>(list: readonly T[], cursor: number): T[] {
  if (list.length === 0) return [];
  const at = cursor % list.length;
  return [...list.slice(at), ...list.slice(0, at)];
}

export async function loadBroadcastState(): Promise<BroadcastState | null> {
  return (await store().get("state/broadcast", { type: "json" })) as BroadcastState | null;
}

export async function saveBroadcastState(state: BroadcastState): Promise<void> {
  await store().setJSON("state/broadcast", state);
}
