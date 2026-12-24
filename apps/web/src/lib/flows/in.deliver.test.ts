/**
 * Bridge in from any Zcash wallet, and one-step delivery: a note with an address to go to
 * exits there on its own once the gate opens (or the ASP approves, in fast mode).
 */
import { createTransfer, type InTransfer, type TransferId } from "@underpass/core";
import type { Address } from "viem";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ua from "../../../../../packages/core/src/fixtures/zcash-keys-ua-pair.json";

const OWNER = "0x00000000000000000000000000000000000000aa" as Address;
const DEST = "0x00000000000000000000000000000000000FE11a" as Address;

const world = {
  gate: null as null | {
    ready: boolean;
    laterDeposits: number;
    etaSeconds: number | null;
    depositedAt?: number;
    laterTimes?: number[];
  },
  exits: [] as { to: string; force: boolean | undefined }[],
  /** The most BNB the relayer swaps to USDT; null when it isn't swapping. */
  swapLimit: (10n ** 18n) as bigint | null,
};

vi.mock("../relayer-details", () => ({ swapLimitWei: () => Promise.resolve(world.swapLimit) }));

vi.mock("../network", async () => {
  const { getNetworkConfig } = await import("@underpass/core");
  return { network: getNetworkConfig("mainnet") };
});
vi.mock("./common", async (orig) => {
  const actual = await orig<typeof import("./common")>();
  return { ...actual, poolGasReserve: () => Promise.resolve(1_000_000_000_000_000n) };
});
vi.mock("./exit", async (orig) => {
  const actual = await orig<typeof import("./exit")>();
  return {
    ...actual,
    gateFor: () => Promise.resolve(world.gate),
    exitNote: (_v: unknown, t: InTransfer, to: string, opts: { force?: boolean } = {}) => {
      world.exits.push({ to, force: opts.force });
      return Promise.resolve({ ...t, step: "withdrawn" });
    },
  };
});
vi.mock("../oneclick", async (orig) => {
  const actual = await orig<typeof import("../oneclick")>();
  return {
    ...actual,
    getQuote: (body: { amount: string }) =>
      Promise.resolve({
        depositAddress: "t1DepositAddressForOneClickXXXXXXXX",
        amountIn: 1_400_000n,
        amountOut: BigInt(body.amount),
        deadline: new Date(Date.now() + 3_600_000).toISOString(),
        seconds: 450,
      }),
  };
});

const { advanceBridgeIn, setDelivery, startBridgeIn } = await import("./in");
type Vault = import("../vault").Vault;

function memoryVault(): Vault {
  const m = new Map<string, unknown>();
  return {
    owner: OWNER,
    put: (n: string, v: unknown) => Promise.resolve(void m.set(n, structuredClone(v))),
    get: (n: string) => Promise.resolve(structuredClone(m.get(n))),
    list: (p: string) => Promise.resolve([...m.keys()].filter((k) => k.startsWith(p))),
    delete: (n: string) => Promise.resolve(void m.delete(n)),
  } as unknown as Vault;
}

let vault: Vault;
beforeEach(() => {
  vault = memoryVault();
  world.swapLimit = 10n ** 18n;
  world.gate = null;
  world.exits = [];
});

const DEPOSIT = 20_000_000_000_000_000n;
const pasted = { shieldedAddress: ua.full, transparentAddress: null };

describe("bridge in from any Zcash wallet", () => {
  it("starts with only a pasted refund address and records where to deliver", async () => {
    const t = await startBridgeIn(
      { vault },
      { depositWei: DEPOSIT, zcash: pasted, deliverTo: DEST.toLowerCase(), fast: true },
    );
    expect(t.step).toBe("funding");
    expect(t.facts.deliverTo).toBe(DEST);
    expect(t.facts.fastMode).toBe(true);
  });

  it("refuses a malformed delivery address before quoting", async () => {
    await expect(
      startBridgeIn({ vault }, { depositWei: DEPOSIT, zcash: pasted, deliverTo: "0x1234" }),
    ).rejects.toThrow(/Not a BSC address/);
  });
});

describe("one-step delivery", () => {
  const note = (facts: InTransfer["facts"]): InTransfer => ({
    ...createTransfer("in", "mainnet", "t-deliver" as TransferId, 1, {
      noteCommitment: "0x01",
      ...facts,
    }),
    step: "in_pool",
  });

  it("waits for the gate and its random delay, then exits to the address on its own", async () => {
    const t = note({ deliverTo: DEST, releaseDelaySeconds: 2 * 3600 });
    const now = Math.floor(Date.now() / 1000);
    world.gate = { ready: false, laterDeposits: 2, etaSeconds: 3 * 86_400 };
    let r = await advanceBridgeIn({ vault }, t);
    expect(r.transfer.step).toBe("in_pool");
    expect(r.detail).toMatch(/2 of 5 deposits/);
    expect(world.exits).toHaveLength(0);

    // The gate opened an hour ago: anyone can compute that, so it still waits its 2 h delay.
    const later = [1, 2, 3, 4, 5].map((i) => now - 3600 - 5 + i);
    world.gate = {
      ready: true,
      laterDeposits: 5,
      etaSeconds: 0,
      depositedAt: now - 30 * 3600,
      laterTimes: later,
    };
    r = await advanceBridgeIn({ vault }, t);
    expect(r.transfer.step).toBe("in_pool");
    expect(r.detail).toMatch(/random time/);
    expect(world.exits).toHaveLength(0);

    // Three hours after it opened, the delay is over.
    world.gate = { ...world.gate, laterTimes: later.map((x) => x - 2 * 3600) };
    r = await advanceBridgeIn({ vault }, t);
    expect(r.transfer.step).toBe("withdrawn");
    expect(world.exits).toEqual([{ to: DEST, force: false }]);
  });

  it("draws a delay for a delivery started before delays existed", async () => {
    world.gate = {
      ready: true,
      laterDeposits: 5,
      etaSeconds: 0,
      depositedAt: Math.floor(Date.now() / 1000) - 30 * 3600,
      laterTimes: [1, 2, 3, 4, 5].map((i) => Math.floor(Date.now() / 1000) - 3600 + i),
    };
    const r = await advanceBridgeIn({ vault }, note({ deliverTo: DEST }));
    expect(r.transfer.facts.releaseDelaySeconds).toBeGreaterThanOrEqual(3600);
    expect(world.exits).toHaveLength(0);
  });

  it("goes before the gate in fast mode", async () => {
    world.gate = { ready: false, laterDeposits: 0, etaSeconds: null };
    const r = await advanceBridgeIn({ vault }, note({ deliverTo: DEST, fastMode: true }));
    expect(r.transfer.step).toBe("withdrawn");
    expect(world.exits).toEqual([{ to: DEST, force: true }]);
  });

  it("leaves a note without a delivery address alone", async () => {
    const r = await advanceBridgeIn({ vault }, note({}));
    expect(r.transfer.step).toBe("in_pool");
    expect(world.exits).toHaveLength(0);
  });
});

describe("setDelivery", () => {
  const note = (facts: InTransfer["facts"]): InTransfer => ({
    ...createTransfer("in", "mainnet", "t-change" as TransferId, 1, {
      noteCommitment: "0x01",
      ...facts,
    }),
    step: "in_pool",
  });
  const OTHER = "0x00000000000000000000000000000000000000Aa";

  it("cancels a delivery so the note waits for a manual exit", async () => {
    const t = await setDelivery({ vault }, note({ deliverTo: DEST, deliverToken: "USDT" }), null);
    expect(t.facts.deliverTo).toBeUndefined();
    expect(t.facts.deliverToken).toBeUndefined();
    world.gate = { ready: true, laterDeposits: 9, etaSeconds: 0, depositedAt: 1, laterTimes: [] };
    const r = await advanceBridgeIn({ vault }, t);
    expect(world.exits).toHaveLength(0);
    expect(r.transfer.step).toBe("in_pool");
  });

  it("changes the address after checking it", async () => {
    const t = await setDelivery({ vault }, note({ deliverTo: DEST }), OTHER.toLowerCase());
    expect(t.facts.deliverTo?.toLowerCase()).toBe(OTHER.toLowerCase());
    expect(t.facts.deliverTo).not.toBe(OTHER.toLowerCase());
    expect(t.facts.releaseDelaySeconds).toBeGreaterThanOrEqual(3600);
    await expect(setDelivery({ vault }, t, "0x1234")).rejects.toThrow(/Not a BSC address/);
  });

  it("checks the relayer's USDT limit again when the address changes", async () => {
    const big = note({
      deliverTo: DEST,
      deliverToken: "USDT",
      noteValue: (2n * 10n ** 18n).toString(),
    });
    world.swapLimit = 10n ** 18n;
    await expect(setDelivery({ vault }, big, OTHER.toLowerCase())).rejects.toThrow(
      /USDT delivery takes up to/,
    );
    world.swapLimit = null;
    await expect(setDelivery({ vault }, big, OTHER.toLowerCase())).rejects.toThrow(
      /isn't swapping to USDT/,
    );
    world.swapLimit = 10n ** 19n;
    const t = await setDelivery({ vault }, big, OTHER.toLowerCase());
    expect(t.facts.deliverToken).toBe("USDT");
  });

  it("refuses once the exit has started", async () => {
    await expect(
      setDelivery({ vault }, note({ deliverTo: DEST, exitStartedAt: 5 }), null),
    ).rejects.toThrow(/already started/);
  });
});
