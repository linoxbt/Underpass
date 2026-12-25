import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { TRAIL } from "./trail";

const txs = TRAIL.flatMap((r) => r.txs);

describe("the transactions Trace lists", () => {
  it("each has its own number, so a link opens the transaction it names", () => {
    expect(new Set(txs.map((t) => t.n)).size).toBe(txs.length);
  });

  it("each points at a record that exists", () => {
    const root = fileURLToPath(new URL("../../../../", import.meta.url));
    expect(txs.map((t) => t.record).filter((r) => r && !existsSync(root + r))).toEqual([]);
  });
});
