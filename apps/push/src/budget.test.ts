import { describe, expect, it, vi } from "vitest";
import { budgetKey, makeSpend, type CounterStore } from "./budget";

function memory(): CounterStore & { data: Map<string, number> } {
  const data = new Map<string, number>();
  return {
    data,
    get: (k) => Promise.resolve(data.get(k) ?? null),
    set: (k, v) => {
      data.set(k, v);
      return Promise.resolve();
    },
  };
}

describe("makeSpend", () => {
  it("lets requests through up to the day's cap, then refuses until the next UTC day", async () => {
    const store = memory();
    let now = Date.parse("2026-12-24T10:00:00Z");
    const spend = makeSpend(() => store, { now: () => now, budget: { "1click-quote": 3 } });
    const results = [];
    for (let i = 0; i < 5; i++) results.push(await spend("1click-quote"));
    expect(results).toEqual([true, true, true, false, false]);
    expect(store.data.get(budgetKey("1click-quote", now))).toBe(3);
    // Other endpoints have their own budget.
    expect(await spend("1click-status")).toBe(true);
    now = Date.parse("2026-12-25T00:00:01Z");
    expect(await spend("1click-quote")).toBe(true);
  });

  it("stops reading the store once it has seen a budget spent", async () => {
    const store = memory();
    const get = vi.spyOn(store, "get");
    const now = Date.parse("2026-12-24T10:00:00Z");
    const spend = makeSpend(() => store, { now: () => now, budget: { "lifi-quote": 1 } });
    await spend("lifi-quote");
    await spend("lifi-quote");
    const reads = get.mock.calls.length;
    await spend("lifi-quote");
    expect(get.mock.calls.length).toBe(reads);
  });

  it("lets the request through when the store is down", async () => {
    const spend = makeSpend(() => ({
      get: () => Promise.reject(new Error("blobs down")),
      set: () => Promise.reject(new Error("blobs down")),
    }));
    expect(await spend("1click-quote")).toBe(true);
  });
});
