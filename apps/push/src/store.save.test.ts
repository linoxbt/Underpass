import { createECDH, randomBytes } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** An in-memory stand-in for the Netlify Blobs store. */
const data = new Map<string, unknown>();
vi.mock("@netlify/blobs", () => ({
  getStore: () => ({
    get: (key: string) => Promise.resolve(data.has(key) ? structuredClone(data.get(key)) : null),
    setJSON: (key: string, value: unknown) => {
      data.set(key, structuredClone(value));
      return Promise.resolve();
    },
    delete: (key: string) => {
      data.delete(key);
      return Promise.resolve();
    },
    list: ({ prefix }: { prefix: string }) =>
      Promise.resolve({
        blobs: [...data.keys()]
          .filter((k) => k.startsWith(prefix))
          .map((key) => ({ key, etag: "" })),
      }),
  }),
}));

const {
  admitNewSubscription,
  deleteOwnSubscription,
  hasSubscription,
  MAX_PER_PUSH_GROUP,
  MAX_SUBSCRIPTIONS,
  NEW_PER_HOUR,
  pruneLimits,
  saveSubscription,
  weekOf,
  WEEK_MS,
} = await import("./store");
const { legacySubscriptionKey, subscriptionKey } = await import("./subscription");

function keys() {
  const ecdh = createECDH("prime256v1");
  ecdh.generateKeys();
  return {
    p256dh: ecdh.getPublicKey().toString("base64url"),
    auth: randomBytes(16).toString("base64url"),
  };
}
const sub = (endpoint: string) => ({ endpoint, keys: keys() });
const NOW = Date.parse("2026-12-24T12:34:56Z");

beforeEach(() => {
  data.clear();
});

describe("saveSubscription", () => {
  it("keeps only the week a subscription was made and last renewed", async () => {
    const s = sub("https://fcm.googleapis.com/fcm/send/a");
    expect(await saveSubscription(s, NOW)).toBe("saved");
    const key = await subscriptionKey(s.endpoint);
    const stored = data.get(key) as { createdAt: number; seenAt: number };
    expect(stored.createdAt).toBe(weekOf(NOW));
    expect(stored.seenAt).toBe(weekOf(NOW));
    expect(stored.createdAt % WEEK_MS).toBe(0);
    // Renewed on another day of a later week: only that week is kept.
    expect(await saveSubscription(s, NOW + 9 * 86_400_000)).toBe("unchanged");
    expect((data.get(key) as { seenAt: number }).seenAt).toBe(weekOf(NOW + 9 * 86_400_000));
    // Another browser's keys for the same endpoint are refused.
    expect(await saveSubscription({ ...s, keys: keys() }, NOW)).toBe("conflict");
  });

  it("moves a subscription saved under the old key form when it is renewed", async () => {
    const s = sub("https://web.push.apple.com/QH0x");
    const legacy = await legacySubscriptionKey(s.endpoint);
    data.set(legacy, { ...s, createdAt: NOW - 1234, seenAt: NOW - 1234 });
    expect(await hasSubscription(s.endpoint)).toBe(true);
    expect(await saveSubscription(s, NOW)).toBe("unchanged");
    expect(data.has(legacy)).toBe(false);
    const moved = data.get(await subscriptionKey(s.endpoint)) as { createdAt: number };
    expect(moved.createdAt).toBe(weekOf(NOW - 1234));
    expect(await deleteOwnSubscription({ ...s, keys: keys() })).toBe("conflict");
    expect(await deleteOwnSubscription(s)).toBe("deleted");
    expect(await hasSubscription(s.endpoint)).toBe(false);
  });

  it("evicts a subscription seen longest ago when a push service's share is full", async () => {
    const old = weekOf(NOW) - 3 * WEEK_MS;
    const stale = new Set<string>();
    for (let i = 0; i < MAX_PER_PUSH_GROUP; i++) {
      const s = sub(`https://fcm.googleapis.com/fcm/send/${String(i)}`);
      const key = await subscriptionKey(s.endpoint);
      // Half left weeks ago; the rest came back this week. A sample of 24 misses every
      // stale one with odds of 1 in 16 million.
      const left = i % 2 === 0;
      if (left) stale.add(key);
      data.set(key, { ...s, createdAt: old, seenAt: left ? old : weekOf(NOW) });
    }
    // Another service's devices are untouched by the flood.
    const apple = sub("https://web.push.apple.com/keep");
    expect(await saveSubscription(apple, NOW)).toBe("saved");
    expect(await saveSubscription(sub("https://fcm.googleapis.com/fcm/send/new"), NOW)).toBe(
      "saved",
    );
    const fcm = [...data.keys()].filter((k) => k.startsWith("subs/fcm/"));
    expect(fcm.length).toBe(MAX_PER_PUSH_GROUP);
    expect([...stale].filter((k) => !data.has(k))).toHaveLength(1);
    expect(data.has(await subscriptionKey(apple.endpoint))).toBe(true);
  });

  it("refuses rather than drop a device renewed this week", async () => {
    for (let i = 0; i < MAX_SUBSCRIPTIONS; i++) {
      const group = i % 2 ? "web.push.apple.com" : "updates.push.services.mozilla.com";
      const s = sub(`https://${group}/x${String(i)}`);
      data.set(await subscriptionKey(s.endpoint), { ...s, createdAt: NOW, seenAt: weekOf(NOW) });
    }
    expect(await saveSubscription(sub("https://fcm.googleapis.com/fcm/send/z"), NOW)).toBe("full");
  });
});

describe("admitNewSubscription", () => {
  it("takes a fixed number of new subscriptions an hour", async () => {
    let admitted = 0;
    for (let i = 0; i < NEW_PER_HOUR + 5; i++) if (await admitNewSubscription(NOW)) admitted++;
    expect(admitted).toBe(NEW_PER_HOUR);
    expect(await admitNewSubscription(NOW + 3_600_000)).toBe(true);
    await pruneLimits(NOW + 3_600_000);
    expect([...data.keys()].filter((k) => k.startsWith("limits/"))).toHaveLength(1);
  });
});
