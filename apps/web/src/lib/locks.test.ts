import { afterEach, describe, expect, it, vi } from "vitest";
import { tryTransferLock, withPoolAccount, withTransferLock } from "./locks";

/** A minimal Web Locks stand-in: one holder per name, waiters served in order. */
function fakeLocks() {
  const held = new Map<string, Promise<void>>();
  return {
    request(
      name: string,
      a: { ifAvailable?: boolean } | ((l: unknown) => Promise<unknown>),
      b?: (l: unknown) => Promise<unknown>,
    ) {
      const opts = typeof a === "function" ? {} : a;
      const fn = typeof a === "function" ? a : (b as (l: unknown) => Promise<unknown>);
      const prev = held.get(name);
      if (prev && opts.ifAvailable) return fn(null);
      const run = (prev ?? Promise.resolve()).then(() => fn({ name }));
      const tail = run.then(
        () => undefined,
        () => undefined,
      );
      held.set(name, tail);
      void tail.then(() => held.get(name) === tail && held.delete(name));
      return run;
    },
  };
}

afterEach(() => vi.unstubAllGlobals());

describe("transfer locks", () => {
  it("runs one step at a time per transfer", async () => {
    vi.stubGlobal("navigator", { locks: fakeLocks() });
    const order: string[] = [];
    let release!: () => void;
    const first = withTransferLock("t1", async () => {
      order.push("a:start");
      await new Promise<void>((r) => (release = r));
      order.push("a:end");
    });
    const second = withTransferLock("t1", () => {
      order.push("b");
      return Promise.resolve();
    });
    await Promise.resolve();
    release();
    await Promise.all([first, second]);
    expect(order).toEqual(["a:start", "a:end", "b"]);
  });

  it("reports busy instead of waiting when another tab holds the lock", async () => {
    vi.stubGlobal("navigator", { locks: fakeLocks() });
    let release!: () => void;
    const holder = withTransferLock("t2", () => new Promise<void>((r) => (release = r)));
    await Promise.resolve();
    expect(await tryTransferLock("t2", () => Promise.resolve(1))).toEqual({ busy: true });
    expect(await tryTransferLock("t3", () => Promise.resolve(2))).toEqual({
      busy: false,
      value: 2,
    });
    release();
    await holder;
    expect(await tryTransferLock("t2", () => Promise.resolve(3))).toEqual({
      busy: false,
      value: 3,
    });
  });

  it("reloads the pool account inside its lock before changing it", async () => {
    vi.stubGlobal("navigator", { locks: fakeLocks() });
    const steps: string[] = [];
    await withPoolAccount(
      "0xAB",
      () => {
        steps.push("reload");
        return Promise.resolve();
      },
      () => {
        steps.push("change");
        return Promise.resolve();
      },
    );
    expect(steps).toEqual(["reload", "change"]);
  });

  it("still runs where the browser has no Web Locks", async () => {
    vi.stubGlobal("navigator", {});
    expect(await tryTransferLock("t4", () => Promise.resolve("ok"))).toEqual({
      busy: false,
      value: "ok",
    });
  });
});
