import { getStore } from "@netlify/blobs";
import { generateVAPIDKeys } from "web-push";
import type { BroadcastState } from "./schedule";
import type { PushSubscriptionJSON } from "./subscription";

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

export type StoredSubscription = PushSubscriptionJSON & { createdAt: number };

export async function saveSubscription(key: string, sub: PushSubscriptionJSON): Promise<void> {
  const value: StoredSubscription = { ...sub, createdAt: Date.now() };
  await store().setJSON(key, value);
}

export async function deleteSubscription(key: string): Promise<void> {
  await store().delete(key);
}

export async function listSubscriptions(): Promise<{ key: string; sub: StoredSubscription }[]> {
  const s = store();
  const { blobs } = await s.list({ prefix: "subs/" });
  const out: { key: string; sub: StoredSubscription }[] = [];
  for (const b of blobs) {
    const sub = (await s.get(b.key, { type: "json" })) as StoredSubscription | null;
    if (sub) out.push({ key: b.key, sub });
  }
  return out;
}

export async function loadBroadcastState(): Promise<BroadcastState | null> {
  return (await store().get("state/broadcast", { type: "json" })) as BroadcastState | null;
}

export async function saveBroadcastState(state: BroadcastState): Promise<void> {
  await store().setJSON("state/broadcast", state);
}
