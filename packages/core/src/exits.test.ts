import { describe, expect, it } from "vitest";
import { publiclyExitedDeposits, type SnapshotDepositRow, type SnapshotExitRow } from "./exits";
import { countLaterDeposits } from "./gate";

const BNB = "0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE";
const dep = (c: string, who: string, wei: string, block: number): SnapshotDepositRow => ({
  outputCommitment: c,
  depositAddress: who,
  asset: BNB,
  depositedValue: wei,
  blockNumber: String(block),
});
const exit = (c: string, who: string, wei: string, block: number): SnapshotExitRow => ({
  commitment: c,
  ragequitter: who,
  asset: BNB.toLowerCase(),
  withdrawnValue: wei,
  blockNumber: String(block),
});

describe("publiclyExitedDeposits", () => {
  it("pairs a ragequit with the deposit whose note it exits", () => {
    const deposits = [dep("1", "0xA", "20", 10), dep("2", "0xB", "20", 11)];
    expect(publiclyExitedDeposits(deposits, [exit("2", "0xb", "20", 20)])).toEqual(new Set(["2"]));
  });

  it("pairs a ragequit of a changed note with its depositor's closest earlier deposit", () => {
    const deposits = [
      dep("1", "0xA", "100", 10),
      dep("2", "0xA", "20", 11),
      dep("3", "0xA", "50", 30),
      dep("4", "0xB", "20", 12),
    ];
    // 15 left from a note that was partly withdrawn: of 0xA's deposits before block 20 that
    // hold at least 15, the 20 is closest. The later 50 and 0xB's deposit can't be it.
    expect(publiclyExitedDeposits(deposits, [exit("99", "0xA", "15", 20)])).toEqual(new Set(["2"]));
  });

  it("pairs each deposit at most once and leaves an exit with no candidate unpaired", () => {
    const deposits = [dep("1", "0xA", "20", 10)];
    const exits = [
      exit("98", "0xA", "20", 20),
      exit("99", "0xA", "20", 21),
      exit("x", "0xC", "1", 5),
    ];
    expect(publiclyExitedDeposits(deposits, exits)).toEqual(new Set(["1"]));
  });
});

describe("countLaterDeposits", () => {
  it("leaves out deposits that left by a public exit", () => {
    const events = [
      { asset: BNB, timestamp: 2 },
      { asset: BNB, timestamp: 3, exited: true },
      { asset: BNB, timestamp: 4 },
    ];
    expect(countLaterDeposits(events, BNB, 1)).toBe(2);
  });
});
