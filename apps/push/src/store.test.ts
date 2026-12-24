import { describe, expect, it } from "vitest";
import { isStale, STALE_MS, type StoredSubscription } from "./store";

const sub = (createdAt: number, seenAt?: number): StoredSubscription => ({
  endpoint: "https://push.example/x",
  keys: { p256dh: "p", auth: "a" },
  createdAt,
  ...(seenAt === undefined ? {} : { seenAt }),
});

describe("isStale", () => {
  it("keeps a subscription its browser renewed recently, and drops one left two weeks", () => {
    const now = 100 * STALE_MS;
    expect(isStale(sub(now - STALE_MS + 1), now)).toBe(false);
    expect(isStale(sub(now - STALE_MS - 1), now)).toBe(true);
    // A renewal counts from when it was seen again, not when it was first saved.
    expect(isStale(sub(now - 3 * STALE_MS, now - 1000), now)).toBe(false);
  });
});
