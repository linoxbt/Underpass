import { describe, expect, it } from "vitest";
import { leafSeed, parseSnapshot } from "./asp";

const row = (i: number, leaf: string | null = String(1000 + i)) => ({
  leaf,
  leafIndex: String(i),
});

describe("leafSeed", () => {
  it("turns snapshot rows into 32-byte hex leaves in index order", () => {
    const seed = leafSeed(
      [
        row(0, "19863876658348546140045224756255354660285272143115726693045936982949144453594"),
        row(1),
      ],
      42n,
    );
    expect(seed?.toBlock).toBe(42n);
    expect(seed?.leaves).toEqual([
      `0x${19863876658348546140045224756255354660285272143115726693045936982949144453594n.toString(16).padStart(64, "0")}`,
      `0x${(1001).toString(16).padStart(64, "0")}`,
    ]);
    for (const l of seed?.leaves ?? []) expect(l).toMatch(/^0x[0-9a-f]{64}$/);
  });

  it("gives nothing rather than a tree with a gap or a bad row", () => {
    expect(leafSeed(undefined, 1n)).toBeUndefined();
    expect(leafSeed([row(0), row(2)], 1n)).toBeUndefined();
    expect(leafSeed([row(0, null)], 1n)).toBeUndefined();
    expect(leafSeed([{ leaf: "1", leafIndex: null }], 1n)).toBeUndefined();
    expect(leafSeed([row(0, "not a number")], 1n)).toBeUndefined();
    expect(leafSeed([row(0, (2n ** 256n).toString())], 1n)).toBeUndefined();
  });

  it("accepts an empty tree", () => {
    expect(leafSeed([], 7n)).toEqual({ toBlock: 7n, leaves: [] });
  });
});

describe("parseSnapshot", () => {
  it("marks a deposit its owner took back with a ragequit", () => {
    const row = (outputCommitment: string) => ({
      txHash: "0x01" as const,
      depositAddress: "0x02",
      outputCommitment,
      depositedValue: "20000000000000000",
      blockNumber: "5",
      blockTimestamp: "2026-12-20T00:00:00.000Z",
      asset: "0xe",
    });
    const a = parseSnapshot({
      snapshotBlockNumber: "9",
      generatedAt: "2026-12-20T00:00:00.000Z",
      deposits: [row("11"), row("12")],
      ragequits: [{ commitment: "12" }],
    });
    expect(a.deposits.map((d) => Boolean(d.exited))).toEqual([false, true]);
  });
});
