/**
 * Underpass service worker: ready notifications only. It caches nothing and never sees the
 * vault. A push carries the public pool tick; the worker checks it against this device's
 * watches and shows one notification. Built to public/sw.js by scripts/build-worker.mjs.
 */
import { evaluateWatch, notificationFor, parsePoolTick, tickFor } from "@underpass/core";
import {
  getIdle,
  getReadyNotified,
  getWatches,
  setIdle,
  setReadyNotified,
} from "../lib/notify-store";

// The project compiles against the DOM lib, so the worker globals it uses are declared here.
type ExtendableEvent = Event & { waitUntil(p: Promise<unknown>): void };
type PushEvent = ExtendableEvent & { data: { json(): unknown } | null };
type NotificationEvent = ExtendableEvent & { notification: Notification & { data: unknown } };
type WindowClient = {
  url: string;
  focus(): Promise<unknown>;
  navigate(url: string): Promise<unknown>;
};
type SwScope = {
  registration: ServiceWorkerRegistration;
  clients: {
    claim(): Promise<void>;
    matchAll(o: { type: "window"; includeUncontrolled: boolean }): Promise<WindowClient[]>;
    openWindow(url: string): Promise<unknown>;
  };
  skipWaiting(): Promise<void>;
  location: Location;
  addEventListener(type: string, fn: (e: never) => void): void;
};
const sw = self as unknown as SwScope;

/** Ring again for a bridge that is still ready after this long; between, updates are silent. */
const READY_REMIND_SECONDS = 6 * 3600;
/**
 * With nothing to watch, the subscription lapses after a random 2 to 5 days. Stopping right
 * after a bridge finished would tell the service when that was.
 */
const IDLE_MIN_SECONDS = 2 * 86_400;
const IDLE_SPREAD_SECONDS = 3 * 86_400;

sw.addEventListener("install", (e: ExtendableEvent) => e.waitUntil(sw.skipWaiting()));
sw.addEventListener("activate", (e: ExtendableEvent) => e.waitUntil(sw.clients.claim()));

sw.addEventListener("push", (e: PushEvent) => e.waitUntil(onPush(e)));

async function onPush(e: PushEvent) {
  let raw: unknown = null;
  try {
    raw = e.data?.json() ?? null;
  } catch {
    raw = null;
  }
  // The test push a new subscription gets: say that notifications are on, and nothing else.
  if (raw && typeof raw === "object" && (raw as { hello?: unknown }).hello === true) {
    await sw.registration.showNotification("Underpass notifications are on", {
      body: "This device will hear when a transfer is ready.",
      tag: "underpass-hello",
      silent: true,
      icon: "/icon.svg",
      data: { url: "/app/activity" },
    });
    return;
  }
  const tick = parsePoolTick(raw);
  const watches = await getWatches().catch(() => []);
  const now = Math.floor(Date.now() / 1000);
  const statuses = tick
    ? watches.flatMap((w) => {
        const pool = tickFor(tick, w.asset);
        return pool ? [evaluateWatch(w, pool, now)] : [];
      })
    : [];
  const n = notificationFor(statuses);
  if (watches.length) await setIdle(null).catch(() => undefined);
  if (!n) {
    if (watches.length === 0) await lapseWhenIdle(now);
    // A push still has to show a notification; this one is quiet.
    await sw.registration.showNotification(
      watches.length ? "A transfer is waiting for the pool" : "Underpass",
      {
        body: watches.length
          ? "Open Underpass to check its progress."
          : "No transfers waiting on this device.",
        tag: "underpass-waiting",
        silent: true,
        icon: "/icon.svg",
        data: { url: "/app/activity" },
      },
    );
    return;
  }

  let ring = false;
  if (n.urgent) {
    const notified = await getReadyNotified().catch(() => ({}) as Record<string, number>);
    const next: Record<string, number> = {};
    for (const s of statuses) {
      if (!s.ready) continue;
      const last = notified[s.watch.id] ?? 0;
      if (now - last >= READY_REMIND_SECONDS) {
        ring = true;
        next[s.watch.id] = now;
      } else {
        next[s.watch.id] = last;
      }
    }
    await setReadyNotified(next).catch(() => undefined);
  }

  await sw.registration.showNotification(n.title, {
    body: n.body,
    tag: n.tag,
    icon: "/icon.svg",
    silent: !ring,
    requireInteraction: n.urgent,
    // `renotify` is not in every DOM lib version; browsers that lack it ignore it.
    ...({ renotify: ring } as object),
    data: { url: n.url },
  });
}

async function lapseWhenIdle(now: number) {
  const idle = await getIdle().catch(() => null);
  if (!idle) {
    const limit = IDLE_MIN_SECONDS + Math.floor(Math.random() * IDLE_SPREAD_SECONDS);
    await setIdle({ since: now, limit }).catch(() => undefined);
  } else if (now - idle.since >= idle.limit) {
    await setIdle(null).catch(() => undefined);
    await unsubscribe();
  }
}

async function unsubscribe() {
  const sub = await sw.registration.pushManager.getSubscription().catch(() => null);
  if (!sub) return;
  await fetch("/api/push/subscription", {
    method: "DELETE",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(sub.toJSON()),
  }).catch(() => undefined);
  await sub.unsubscribe().catch(() => undefined);
}

sw.addEventListener("notificationclick", (e: NotificationEvent) => {
  e.notification.close();
  const data = e.notification.data as { url?: unknown } | null;
  // Only a path on this site: "//host" or "/\\host" would leave it.
  const raw = typeof data?.url === "string" && /^\/(?![/\\])/.test(data.url) ? data.url : "";
  const target = new URL(raw || "/app/keep", sw.location.origin);
  const url = target.origin === sw.location.origin ? target.href : `${sw.location.origin}/app/keep`;
  e.waitUntil(
    (async () => {
      const open = await sw.clients.matchAll({ type: "window", includeUncontrolled: true });
      const tab = open.find((c) => new URL(c.url).origin === sw.location.origin);
      if (tab) {
        await tab.navigate(url).catch(() => undefined);
        await tab.focus();
      } else {
        await sw.clients.openWindow(url);
      }
    })(),
  );
});
