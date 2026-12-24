import { describe, expect, it, vi } from "vitest";

vi.mock("./network", async () => {
  const { getNetworkConfig } = await import("@underpass/core");
  return { network: getNetworkConfig("mainnet") };
});

const { laterDeposits, verifyLaterDeposits, LATER_DEPOSIT_LOG_RANGE } = await import("./asp");
type PoolDeposit = Parameters<typeof verifyLaterDeposits>[0][number];

const BNB = "0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE";
const hash = (n: number) => `0x${n.toString(16).padStart(64, "0")}` as const;
const dep = (n: number, block: bigint, extra: Partial<PoolDeposit> = {}): PoolDeposit => ({
  asset: BNB,
  commitment: BigInt(1000 + n),
  value: 10n ** 17n,
  txHash: hash(n),
  blockNumber: block,
  timestamp: 1_000 + n,
  ...extra,
});
const log = (d: PoolDeposit) => ({
  transactionHash: d.txHash,
  args: { outputCommitment: d.commitment, depositedValue: d.value },
});

function client(logs: ReturnType<typeof log>[]) {
  const getLogs = vi.fn((range: { fromBlock: bigint; toBlock: bigint }) =>
    range.toBlock >= range.fromBlock ? Promise.resolve(logs) : Promise.resolve([]),
  );
  return { getLogs };
}

describe("laterDeposits", () => {
  it("counts what the gate counts: later, same asset, not taken back, not own, as large", () => {
    const mine = dep(0, 1n);
    const activity = {
      deposits: [
        mine,
        dep(1, 2n),
        dep(2, 3n, { exited: true }),
        dep(3, 4n, { value: 1n }),
        dep(4, 5n, { asset: "0x55d398326f99059ff775485246999027b3197955" }),
        dep(5, 6n),
        dep(6, 7n),
      ],
      generatedAt: "",
      snapshotBlock: 9n,
      seeds: { state: undefined, keystore: undefined },
    };
    const own = new Set([BigInt(1006)]);
    expect(laterDeposits(activity, mine, own).map((d) => d.timestamp)).toEqual([1001, 1005]);
  });
});

describe("verifyLaterDeposits", () => {
  it("confirms deposits the chain has, with one read ending at the newest", async () => {
    const counted = [dep(1, 100n), dep(2, 200n), dep(3, 300n)];
    const c = client(counted.map(log));
    expect(await verifyLaterDeposits(counted, c as never)).toEqual({
      checked: 3,
      missing: [],
      unchecked: 0,
    });
    expect(c.getLogs).toHaveBeenCalledTimes(1);
    const range = c.getLogs.mock.calls[0]?.[0];
    expect(range?.toBlock).toBe(300n);
    expect(range?.fromBlock).toBe(0n);
  });

  it("finds a deposit the ASP lists but the chain doesn't, or with another value", async () => {
    const real = dep(1, 100n);
    const fake = dep(2, 200n);
    const bigger = dep(3, 300n);
    const c = client([log(real), log({ ...bigger, value: 1n })]);
    const r = await verifyLaterDeposits([real, fake, bigger], c as never);
    expect(r.checked).toBe(1);
    expect(r.missing.map((d) => d.timestamp)).toEqual([fake.timestamp, bigger.timestamp]);
  });

  it("reads at most the bounded range and says how many it couldn't check", async () => {
    const newest = 1_000_000n;
    const old = dep(1, newest - LATER_DEPOSIT_LOG_RANGE);
    const recent = dep(2, newest - LATER_DEPOSIT_LOG_RANGE + 1n);
    const last = dep(3, newest);
    const c = client([log(recent), log(last)]);
    expect(await verifyLaterDeposits([old, recent, last], c as never)).toEqual({
      checked: 2,
      missing: [],
      unchecked: 1,
    });
    const range = c.getLogs.mock.calls[0]?.[0];
    expect((range?.toBlock ?? 0n) - (range?.fromBlock ?? 0n) + 1n).toBe(LATER_DEPOSIT_LOG_RANGE);
  });

  it("reads nothing when nothing is counted", async () => {
    const c = client([]);
    expect(await verifyLaterDeposits([], c as never)).toEqual({
      checked: 0,
      missing: [],
      unchecked: 0,
    });
    expect(c.getLogs).not.toHaveBeenCalled();
  });
});
