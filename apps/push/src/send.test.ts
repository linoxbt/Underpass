import { buildPoolTick } from "@underpass/core";
import { createECDH, randomBytes } from "node:crypto";
import { generateRequestDetails, generateVAPIDKeys } from "web-push";
import { describe, expect, it } from "vitest";
import { VAPID_SUBJECT } from "./send";

describe("a tick as a Web Push request", () => {
  it("encrypts the tick for the subscriber and signs it with VAPID", () => {
    const ecdh = createECDH("prime256v1");
    ecdh.generateKeys();
    const sub = {
      endpoint: "https://fcm.googleapis.com/fcm/send/test",
      keys: {
        p256dh: ecdh.getPublicKey().toString("base64url"),
        auth: randomBytes(16).toString("base64url"),
      },
    };
    const tick = buildPoolTick([], "0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE", 1_800_000_000);
    const req = generateRequestDetails(sub, JSON.stringify(tick), {
      vapidDetails: { subject: VAPID_SUBJECT, ...generateVAPIDKeys() },
      TTL: 3600,
    });
    expect(req.endpoint).toBe(sub.endpoint);
    expect(req.headers["Content-Encoding"]).toBe("aes128gcm");
    expect(String(req.headers.Authorization)).toMatch(/^vapid t=.+, k=.+/);
    // The body is ciphertext, not the tick.
    expect(Buffer.from(req.body).toString()).not.toContain("deposits");
  });
});

describe("the subscription cursor", () => {
  it("starts each run where the last one stopped and wraps around", async () => {
    const { fromCursor } = await import("./store");
    expect(fromCursor([1, 2, 3, 4], 0)).toEqual([1, 2, 3, 4]);
    expect(fromCursor([1, 2, 3, 4], 3)).toEqual([4, 1, 2, 3]);
    expect(fromCursor([1, 2, 3, 4], 6)).toEqual([3, 4, 1, 2]);
    expect(fromCursor([], 5)).toEqual([]);
  });

  it("sends a new subscriber a hello the worker recognises", async () => {
    const { HELLO_PAYLOAD } = await import("./send");
    expect(JSON.parse(HELLO_PAYLOAD)).toEqual({ hello: true });
  });
});
