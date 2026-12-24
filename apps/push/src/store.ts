import { getStore } from "@netlify/blobs";
import { generateVAPIDKeys } from "web-push";
import type { BroadcastState } from "./schedule";
import {
  groupOfKey,
  legacySubscriptionKey,
  sameKeys,
  subscriptionKey,
  type PushSubscriptionJSON,
} from "./subscription";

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
  /** The start of the UTC week it was first saved (see weekOf). */
  createdAt: number;
  /**
   * The start of the UTC week its browser last registered it again. The app does so about
   * daily whenever notifications are on, watched or not, and the week is all that is kept, so
   * the store can't tell which days a device came back.
   */
  seenAt?: number;
  /** Sends in a row that failed for a reason other than the browser dropping it. */
  failures?: number;
};

export const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/** The start of the week `ms` falls in (weeks counted from the Unix epoch, a Thursday). */
export function weekOf(ms: number): number {
  return Math.floor(ms / WEEK_MS) * WEEK_MS;
}

/**
 * A subscription its browser hasn't renewed in 30 days is dropped. The app renews it about
 * once a day whenever it opens with notifications on, so only a device that left loses it.
 * Without this the store fills with such devices. Renewals are kept by the week, so a
 * subscription goes between 30 and 37 days after its device's last visit.
 */
export const STALE_MS = 30 * 24 * 60 * 60 * 1000;

export function isStale(sub: StoredSubscription, now: number): boolean {
  return now - (sub.seenAt ?? sub.createdAt) > STALE_MS;
}

/** The most subscriptions kept: a tick must reach them all within one scheduled run. */
export const MAX_SUBSCRIPTIONS = 5_000;
/**
 * The most kept for one push service. Anyone can mint real subscriptions on one service (a
 * browser makes them for free), so a flood through it can fill only its own share and can't
 * push out the devices on the others.
 */
export const MAX_PER_PUSH_GROUP = 3_500;
/** New subscriptions the whole site takes in an hour; renewals don't count. */
export const NEW_PER_HOUR = 200;
/** Subscriptions read to pick one to evict when the store is full. */
export const EVICTION_SAMPLE = 24;
/** Failed sends in a row before a subscription is dropped (about a day of ticks). */
export const MAX_FAILURES = 8;

export type SaveResult = "saved" | "unchanged" | "conflict" | "full";

async function existingKey(endpoint: string): Promise<string | null> {
  const s = store();
  const key = await subscriptionKey(endpoint);
  if ((await s.get(key, { type: "json" })) !== null) return key;
  const legacy = await legacySubscriptionKey(endpoint);
  if ((await s.get(legacy, { type: "json" })) !== null) return legacy;
  return null;
}

/**
 * Takes one new subscription out of this hour's allowance, or returns false when it is used
 * up. Counted in a blob without an atomic increment, so it is approximate under a burst.
 */
export async function admitNewSubscription(now = Date.now()): Promise<boolean> {
  const s = store();
  const key = `limits/new-subs/${new Date(now).toISOString().slice(0, 13)}`;
  const used = (await s.get(key, { type: "json" })) as number | null;
  const n = typeof used === "number" && Number.isFinite(used) ? used : 0;
  if (n >= NEW_PER_HOUR) return false;
  await s.setJSON(key, n + 1);
  return true;
}

/** Drops the hourly counters of earlier hours. */
export async function pruneLimits(now = Date.now()): Promise<void> {
  const s = store();
  const current = `limits/new-subs/${new Date(now).toISOString().slice(0, 13)}`;
  const { blobs } = await s.list({ prefix: "limits/new-subs/" });
  await Promise.all(blobs.filter((b) => b.key !== current).map((b) => s.delete(b.key)));
}

const lastSeen = (sub: StoredSubscription) => sub.seenAt ?? sub.createdAt;

/**
 * Makes room by dropping the subscription seen longest ago, among a random sample of `keys`.
 * Only one not renewed this week goes: a full store of devices that all came back this week
 * refuses newcomers rather than drop a device in use.
 */
async function evictOne(keys: readonly string[], now: number): Promise<boolean> {
  if (keys.length === 0) return false;
  const s = store();
  const pool = [...keys];
  const sample: string[] = [];
  while (sample.length < EVICTION_SAMPLE && pool.length) {
    const i = Math.floor(Math.random() * pool.length);
    sample.push(pool[i] as string);
    pool.splice(i, 1);
  }
  const read = await Promise.all(
    sample.map(async (key) => ({
      key,
      sub: (await s.get(key, { type: "json" })) as StoredSubscription | null,
    })),
  );
  const week = weekOf(now);
  let oldest: { key: string; at: number } | null = null;
  for (const { key, sub } of read) {
    // Already gone: that is the room needed.
    if (!sub) return true;
    const at = lastSeen(sub);
    if (at >= week) continue;
    if (!oldest || at < oldest.at) oldest = { key, at };
  }
  if (!oldest) return false;
  await s.delete(oldest.key);
  return true;
}

/**
 * Saves a subscription. The same endpoint with other keys is refused: only the browser that
 * holds the endpoint's keys may replace it. A full store (or a full share for this push
 * service) drops the subscription seen longest ago to make room, if one wasn't renewed this
 * week. A subscription saved under the old key form moves to the new one when renewed.
 */
export async function saveSubscription(
  sub: PushSubscriptionJSON,
  now = Date.now(),
): Promise<SaveResult> {
  const s = store();
  const key = await subscriptionKey(sub.endpoint);
  const found = await existingKey(sub.endpoint);
  if (found) {
    const existing = (await s.get(found, { type: "json" })) as StoredSubscription | null;
    if (existing) {
      if (!sameKeys(existing, sub)) return "conflict";
      const renewed: StoredSubscription = {
        ...existing,
        createdAt: weekOf(existing.createdAt),
        seenAt: weekOf(now),
      };
      await s.setJSON(key, renewed);
      if (found !== key) await s.delete(found);
      return "unchanged";
    }
  }
  const group = groupOfKey(key);
  const { blobs } = await s.list({ prefix: "subs/" });
  const all = blobs.map((b) => b.key);
  const same = all.filter((k) => groupOfKey(k) === group);
  if (same.length >= MAX_PER_PUSH_GROUP) {
    if (!(await evictOne(same, now))) return "full";
  } else if (all.length >= MAX_SUBSCRIPTIONS) {
    if (!(await evictOne(all, now))) return "full";
  }
  const value: StoredSubscription = { ...sub, createdAt: weekOf(now), seenAt: weekOf(now) };
  await s.setJSON(key, value);
  return "saved";
}

export async function hasSubscription(endpoint: string): Promise<boolean> {
  return (await existingKey(endpoint)) !== null;
}

/** Deletes a subscription, but only for a caller that sent its keys. */
export async function deleteOwnSubscription(sub: PushSubscriptionJSON) {
  const s = store();
  const key = await existingKey(sub.endpoint);
  if (!key) return "missing";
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
