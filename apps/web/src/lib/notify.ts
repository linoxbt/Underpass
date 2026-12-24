"use client";

import { isTerminal, watchSize, type Transfer, type Watch } from "@underpass/core";
import { findDeposit, loadPoolActivity } from "./asp";
import { network } from "./network";
import { clearWatches, getWatches, setWatchesFor } from "./notify-store";
import type { Vault } from "./vault";

/**
 * "Notify me when it's ready". The push service broadcasts public pool data to every
 * subscriber; this device keeps its own watches and decides when to ring (see sw/sw.ts).
 * Finishing a bridge still needs the vault, so the notification brings the user back to
 * unlock: nothing here can spend.
 */

const PREF_KEY = "underpass.notify";
/**
 * The endpoint last registered with the service and when, as `endpoint|ms`. It is sent again
 * once a day: the service drops a subscription after repeated send failures, and the browser
 * would otherwise never find out.
 */
const SENT_KEY = "underpass.notify.endpoint";
const RESEND_MS = 24 * 60 * 60 * 1000;
export const NOTIFY_CHANGED = "underpass:notify-changed";

/** The push service watches the mainnet pool only. */
export const notifyNetwork = network.network === "mainnet";

export function notifySupported(): boolean {
  return (
    typeof window !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

/** iPhone and iPad only deliver web push to a site added to the Home Screen. */
export function needsHomeScreen(): boolean {
  if (typeof window === "undefined") return false;
  const ios =
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const standalone =
    window.matchMedia?.("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return ios && !standalone && !("PushManager" in window);
}

export function notifyEnabled(): boolean {
  if (typeof window === "undefined") return false;
  return (
    localStorage.getItem(PREF_KEY) === "on" &&
    notifySupported() &&
    Notification.permission === "granted"
  );
}

function setPref(on: boolean) {
  if (on) localStorage.setItem(PREF_KEY, "on");
  else localStorage.removeItem(PREF_KEY);
  window.dispatchEvent(new Event(NOTIFY_CHANGED));
}

async function registration(): Promise<ServiceWorkerRegistration> {
  const existing = await navigator.serviceWorker.getRegistration("/");
  if (existing) return existing;
  await navigator.serviceWorker.register("/sw.js", { scope: "/" });
  return navigator.serviceWorker.ready;
}

function b64urlToBytes(s: string): Uint8Array<ArrayBuffer> {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4);
  const bin = atob(b64);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function sendSubscription(method: "POST" | "DELETE", sub: PushSubscription) {
  const res = await fetch("/api/push/subscription", {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(sub.toJSON()),
  });
  if (!res.ok && res.status !== 404) throw new Error(`Notification service: HTTP ${res.status}`);
}

/**
 * Subscribes this device and registers it with the service. Needs permission, so the first
 * call must come from a tap. Later calls send nothing unless the browser has a new
 * subscription (it dropped the old one, or the worker let it lapse while idle) or a day has
 * passed since the last registration.
 */
async function subscribe(): Promise<void> {
  const reg = await registration();
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    const res = await fetch("/api/push/key");
    if (!res.ok) throw new Error(`Notification service: HTTP ${res.status}`);
    const { publicKey } = (await res.json()) as { publicKey?: string };
    if (!publicKey) throw new Error("Notification service sent no key");
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: b64urlToBytes(publicKey),
    });
  }
  const [sentFor, sentAt] = (localStorage.getItem(SENT_KEY) ?? "").split("|");
  if (sentFor === sub.endpoint && Date.now() - Number(sentAt) < RESEND_MS) return;
  await sendSubscription("POST", sub);
  localStorage.setItem(SENT_KEY, `${sub.endpoint}|${Date.now()}`);
}

async function unsubscribe(): Promise<void> {
  localStorage.removeItem(SENT_KEY);
  const reg = await navigator.serviceWorker.getRegistration("/");
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return;
  await sendSubscription("DELETE", sub).catch(() => undefined);
  await sub.unsubscribe().catch(() => undefined);
}

/** Turns notifications on and watches `transfers` straight away. */
export async function enableNotify(vault: Vault, transfers: readonly Transfer[]): Promise<void> {
  if (!notifySupported()) throw new Error("This browser can't show notifications.");
  const permission = await Notification.requestPermission();
  if (permission !== "granted") throw new Error("Notifications are blocked for this site.");
  await subscribe();
  setPref(true);
  await syncWatches(vault, transfers);
}

export async function disableNotify(): Promise<void> {
  setPref(false);
  await clearWatches().catch(() => undefined);
  await unsubscribe();
}

/**
 * The transfers a notification can help: waiting on the pool, with nothing to do in the tab.
 * A deposit still in review is watched too; its notification says only that it may be ready.
 */
export function watchable(t: Transfer): boolean {
  if (isTerminal(t)) return false;
  return t.direction === "out"
    ? t.step === "awaiting_asp" || t.step === "gated"
    : t.step === "in_pool";
}

/** What decides a device's watches; syncing again is needed only when this changes. */
export function watchKey(transfers: readonly Transfer[]): string {
  return transfers
    .filter(watchable)
    .map((t) => `${t.id}:${t.step}:${t.facts.noteCommitment ?? ""}`)
    .sort()
    .join("|");
}

/**
 * Brings this device's watches for `owner` in line with its transfers. The subscription is
 * left alone: starting and stopping it with each bridge would show the service when this
 * device's deposits and withdrawals happen. While nothing is watched, the worker lets it
 * lapse only after a random few days (see sw/sw.ts).
 */
const SLOT_NAME = "notify/slot";

/** Slot lookups per wallet, shared so two syncs at once mint one slot, not two. */
const slots = new Map<string, Promise<string>>();

/** This wallet's watch slot: a random id kept in the vault (see notify-store). */
function watchSlot(vault: Vault): Promise<string> {
  const owner = vault.owner.toLowerCase();
  let slot = slots.get(owner);
  if (!slot) {
    slot = (async () => {
      const have = await vault.get<string>(SLOT_NAME);
      if (typeof have === "string" && have) return have;
      const fresh = crypto.randomUUID();
      await vault.put(SLOT_NAME, fresh);
      return fresh;
    })();
    slots.set(owner, slot);
    slot.catch(() => slots.delete(owner));
  }
  return slot;
}

function ownLaterOf(
  own: readonly { asset: string; timestamp: number }[],
  dep: { asset: string; timestamp: number },
): { ownLater?: number[] } {
  const later = own
    .filter((o) => o.asset.toLowerCase() === dep.asset.toLowerCase() && o.timestamp > dep.timestamp)
    .map((o) => o.timestamp);
  return later.length ? { ownLater: later } : {};
}

/** Syncs run one after another, so the latest transfers always win. */
let syncChain: Promise<void> = Promise.resolve();

export function syncWatches(vault: Vault, transfers: readonly Transfer[]): Promise<void> {
  const run = syncChain.then(() => syncWatchesNow(vault, transfers));
  syncChain = run.catch(() => undefined);
  return run;
}

async function syncWatchesNow(vault: Vault, transfers: readonly Transfer[]): Promise<void> {
  if (!notifyEnabled() || !notifyNetwork) return;
  const waiting = transfers.filter((t) => watchable(t) && t.facts.noteCommitment);
  const watches: Watch[] = [];
  if (waiting.length) {
    const activity = await loadPoolActivity();
    // When each of the user's own deposits landed, so the device can leave them out.
    const own = transfers.flatMap((t) => {
      const c = t.facts.noteCommitment;
      const d = c ? findDeposit(activity, c as `0x${string}`) : undefined;
      return d ? [d] : [];
    });
    for (const t of waiting) {
      const dep = findDeposit(activity, t.facts.noteCommitment as `0x${string}`);
      // Not in the ASP's list yet: the next sync adds it.
      if (!dep) continue;
      watches.push({
        id: t.id,
        kind: t.direction === "out" ? "bridge-out" : "exit",
        asset: dep.asset,
        depositedAt: dep.timestamp,
        size: watchSize(dep.value),
        ...(t.step === "awaiting_asp" ? { inReview: true } : {}),
        ...(t.facts.fastMode ? { fast: true } : {}),
        ...(t.facts.releaseDelaySeconds ? { releaseDelay: t.facts.releaseDelaySeconds } : {}),
        ...ownLaterOf(own, dep),
      });
    }
  }
  await setWatchesFor(await watchSlot(vault), watches, vault.owner);
  // A lapsed subscription comes back while something is watched (it sends only when new).
  if ((await getWatches()).length) await subscribe();
}
