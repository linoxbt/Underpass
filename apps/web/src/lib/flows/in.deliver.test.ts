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
  gate: null as null | { ready: boolean; laterDeposits: number; etaSeconds: number | null },
  exits: [] as { to: string; force: boolean | undefined }[],
};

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

const { advanceBridgeIn, startBridgeIn } = await import("./in");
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

  it("waits for the gate, then exits to the address on its own", async () => {
    const t = note({ deliverTo: DEST });
    world.gate = { ready: false, laterDeposits: 2, etaSeconds: 3 * 86_400 };
    let r = await advanceBridgeIn({ vault }, t);
    expect(r.transfer.step).toBe("in_pool");
    expect(r.detail).toMatch(/2 of 5 deposits/);
    expect(world.exits).toHaveLength(0);

    world.gate = { ready: true, laterDeposits: 5, etaSeconds: 0 };
    r = await advanceBridgeIn({ vault }, t);
    expect(r.transfer.step).toBe("withdrawn");
    expect(world.exits).toEqual([{ to: DEST, force: false }]);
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
