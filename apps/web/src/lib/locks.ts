/**
 * One transfer, one worker, across every tab of this site. Without this, two open tabs both
 * run the background runner on the same transfer: each can make its own one-time key, and the
 * second save overwrites the key the first tab's withdrawal pays. The Web Locks API holds a
 * named lock per transfer until the step finishes, even across tabs.
 */
const lockName = (id: string) => `underpass:transfer:${id}`;

function locks(): LockManager | undefined {
  return typeof navigator !== "undefined" && "locks" in navigator ? navigator.locks : undefined;
}

/** Runs `fn` with the transfer's lock, waiting for another tab to finish first. */
export async function withTransferLock<T>(id: string, fn: () => Promise<T>): Promise<T> {
  const lm = locks();
  if (!lm) return fn();
  return lm.request(lockName(id), fn);
}

/** Runs `fn` only if no other tab holds the transfer's lock; otherwise returns `busy`. */
export async function tryTransferLock<T>(
  id: string,
  fn: () => Promise<T>,
): Promise<{ busy: false; value: T } | { busy: true }> {
  const lm = locks();
  if (!lm) return { busy: false, value: await fn() };
  let out: { busy: false; value: T } | { busy: true } = { busy: true };
  await lm.request(lockName(id), { ifAvailable: true }, async (lock) => {
    if (lock) out = { busy: false, value: await fn() };
  });
  return out;
}
