import { describe, expect, it } from "vitest";
import type { Vault } from "./vault";
import { guardVault } from "./vault-guard";

class FakeVault {
  readonly owner = "0xaa";
  data = new Map<string, unknown>();
  get(name: string) {
    return Promise.resolve(this.data.get(name));
  }
  put(name: string, value: unknown) {
    this.data.set(name, value);
    return Promise.resolve();
  }
  delete(name: string) {
    this.data.delete(name);
    return Promise.resolve();
  }
}

describe("guardVault", () => {
  it("reads and writes while the session is live, and only reads once it is locked", async () => {
    const inner = new FakeVault();
    let live = true;
    const v = guardVault(inner as unknown as Vault, () => live);
    expect(v.owner).toBe("0xaa");
    await v.put("a", 1);
    expect(await v.get("a")).toBe(1);
    live = false;
    expect(await v.get("a")).toBe(1);
    await expect(v.put("a", 2)).rejects.toThrow(/locked/);
    await expect(v.delete("a")).rejects.toThrow(/locked/);
    expect(inner.data.get("a")).toBe(1);
  });
});
