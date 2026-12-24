import type { Watch } from "@underpass/core";

/**
 * What the service worker needs to tell whether a bridge is ready, kept outside the encrypted
 * vault because the worker runs when the vault is locked. It holds transfer ids, their kind,
 * the hour after their deposit, its size rounded up to two figures and a count of the user's
 * own later deposits: no keys, addresses, exact times or amounts (see watchFor in notify.ts).
 * Both the page and the worker use it.
 */
const DB = "underpass-notify";
const STORE = "kv";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB unavailable"));
  });
}

async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>) {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = fn(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = () => reject(tx.error ?? new Error("IndexedDB write failed"));
    });
  } finally {
    db.close();
  }
}

/**
 * Watches per wallet, so unlocking with a second wallet doesn't drop the first one's. Each
 * wallet's slot is a random id kept in its vault, so this unencrypted store never names a
 * wallet next to its deposit times. Older builds keyed it by the wallet address.
 */
type WatchMap = Record<string, Watch[]>;

async function getWatchMap(): Promise<WatchMap> {
  const v = await run<unknown>("readonly", (s) => s.get("watches"));
  return v && typeof v === "object" && !Array.isArray(v) ? (v as WatchMap) : {};
}

/** Every watch on this device, whichever wallet it belongs to. */
export async function getWatches(): Promise<Watch[]> {
  return Object.values(await getWatchMap()).flat();
}

export async function setWatchesFor(
  slot: string,
  watches: readonly Watch[],
  legacyOwner?: string,
): Promise<void> {
  // Read and write in one transaction, so two syncs at once can't each drop the other's slot.
  const db = await open();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      const store = tx.objectStore(STORE);
      const req = store.get("watches");
      req.onsuccess = () => {
        const v: unknown = req.result;
        const map: WatchMap =
          v && typeof v === "object" && !Array.isArray(v) ? (v as WatchMap) : {};
        if (legacyOwner) delete map[legacyOwner.toLowerCase()];
        if (watches.length) map[slot] = [...watches];
        else delete map[slot];
        store.put(map, "watches");
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("IndexedDB write failed"));
    });
  } finally {
    db.close();
  }
}

export async function clearWatches(): Promise<void> {
  await run("readwrite", (s) => s.put({}, "watches"));
}

/** Since when (Unix seconds) the device has watched nothing, and how long it waits then. */
export type Idle = { since: number; limit: number };

export async function getIdle(): Promise<Idle | null> {
  const v = await run<unknown>("readonly", (s) => s.get("idle"));
  return v && typeof v === "object" ? (v as Idle) : null;
}

export async function setIdle(idle: Idle | null): Promise<void> {
  await run("readwrite", (s) => s.put(idle, "idle"));
}

/** When each watch last got a "ready" notification, so a ready bridge isn't announced every tick. */
export async function getReadyNotified(): Promise<Record<string, number>> {
  const v = await run<unknown>("readonly", (s) => s.get("readyNotified"));
  return v && typeof v === "object" ? (v as Record<string, number>) : {};
}

export async function setReadyNotified(map: Record<string, number>): Promise<void> {
  await run("readwrite", (s) => s.put(map, "readyNotified"));
}
