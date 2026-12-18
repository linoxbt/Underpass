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

/**
 * One change at a time to a Privacy Pools account, across tabs. Each tab holds its own copy of
 * the account in memory; two tabs depositing or withdrawing at once would hand out the same
 * note index, and one tab's save would drop the other's note. Inside the lock the account is
 * reloaded from the vault first, so the change starts from the latest saved state.
 */
export async function withPoolAccount<T>(
  owner: string,
  reload: () => Promise<void>,
  fn: () => Promise<T>,
): Promise<T> {
  const run = async () => {
    await reload();
    return fn();
  };
  const lm = locks();
  if (!lm) return run();
  return lm.request(`underpass:pool:${owner.toLowerCase()}`, run);
}
