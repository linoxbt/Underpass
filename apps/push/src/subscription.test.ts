import { describe, expect, it } from "vitest";
import { createECDH, randomBytes } from "node:crypto";
import {
  groupOfKey,
  isCurvePoint,
  isPushHost,
  legacySubscriptionKey,
  parseSubscription,
  pushGroup,
  subscriptionKey,
} from "./subscription";

const ecdh = createECDH("prime256v1");
ecdh.generateKeys();
const keys = {
  p256dh: ecdh.getPublicKey().toString("base64url"),
  auth: randomBytes(16).toString("base64url"),
};

describe("parseSubscription", () => {
  it("accepts the push services browsers use", () => {
    for (const endpoint of [
      "https://fcm.googleapis.com/fcm/send/abc",
      "https://updates.push.services.mozilla.com/wpush/v2/abc",
      "https://web.push.apple.com/QH0x",
      "https://wns2-par02p.notify.windows.com/w/?token=abc",
    ]) {
      expect(parseSubscription({ endpoint, keys })).toEqual({ endpoint, keys });
    }
  });

  it("refuses other hosts, plain http, ports and credentials", () => {
    for (const endpoint of [
      "https://evil.example/fcm.googleapis.com",
      "https://fcm.googleapis.com.evil.example/x",
      "http://fcm.googleapis.com/x",
      "https://fcm.googleapis.com:8443/x",
      "https://user:pw@fcm.googleapis.com/x",
      "not a url",
    ]) {
      expect(parseSubscription({ endpoint, keys })).toBeNull();
    }
  });

  it("refuses missing or malformed keys", () => {
    const endpoint = "https://fcm.googleapis.com/fcm/send/abc";
    expect(parseSubscription({ endpoint })).toBeNull();
    expect(parseSubscription({ endpoint, keys: { ...keys, auth: "short" } })).toBeNull();
    expect(parseSubscription({ endpoint, keys: { ...keys, p256dh: "!".repeat(87) } })).toBeNull();
    // Right length, but not an uncompressed point (no 0x04 first byte).
    expect(parseSubscription({ endpoint, keys: { ...keys, p256dh: "A".repeat(87) } })).toBeNull();
    expect(
      parseSubscription({
        endpoint,
        keys: { ...keys, auth: randomBytes(15).toString("base64url") },
      }),
    ).toBeNull();
    expect(parseSubscription(null)).toBeNull();
  });

  it("drops fields it doesn't need", () => {
    const endpoint = "https://fcm.googleapis.com/fcm/send/abc";
    expect(parseSubscription({ endpoint, keys, expirationTime: null, wallet: "0x1" })).toEqual({
      endpoint,
      keys,
    });
  });
});

describe("isCurvePoint", () => {
  it("accepts a real P-256 key and refuses a point off the curve", async () => {
    expect(await isCurvePoint(keys.p256dh)).toBe(true);
    const off = Buffer.from(keys.p256dh, "base64url");
    off[64] = (off[64] ?? 0) ^ 1;
    expect(await isCurvePoint(off.toString("base64url"))).toBe(false);
  });
});

describe("isPushHost", () => {
  it("matches exact hosts and their subdomains only", () => {
    expect(isPushHost("FCM.googleapis.com")).toBe(true);
    expect(isPushHost("a.notify.windows.com")).toBe(true);
    expect(isPushHost("notify.windows.com.evil.example")).toBe(false);
  });
});

describe("subscriptionKey", () => {
  it("is a stable hash under subs/<push service>/", async () => {
    const a = await subscriptionKey("https://fcm.googleapis.com/fcm/send/abc");
    expect(a).toMatch(/^subs\/fcm\/[0-9a-f]{64}$/);
    expect(await subscriptionKey("https://fcm.googleapis.com/fcm/send/abc")).toBe(a);
    expect(groupOfKey(a)).toBe("fcm");
    // The legacy key is the same hash without the service.
    const legacy = await legacySubscriptionKey("https://fcm.googleapis.com/fcm/send/abc");
    expect(a.endsWith(legacy.slice("subs/".length))).toBe(true);
    expect(groupOfKey(legacy)).toBeNull();
  });
  it("names each push service's group", () => {
    expect(pushGroup("https://wns2-par02p.notify.windows.com/w/?token=a")).toBe("windows");
    expect(pushGroup("https://updates.push.services.mozilla.com/wpush/v2/a")).toBe("mozilla");
    expect(pushGroup("https://web.push.apple.com/QH0x")).toBe("apple");
    expect(pushGroup("https://evil.example/x")).toBeNull();
  });
});
