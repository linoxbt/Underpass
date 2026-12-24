/**
 * Bridge in's pool deposit, made by the one-time key: a deposit the node dropped is signed
 * again under the same nonce, and a pay link deposits the round amount it asked for or
 * nothing.
 */
import { createTransfer, applyEvent, type InTransfer, type TransferId } from "@underpass/core";
import { serializeTransaction, type Address, type Hex } from "viem";
import { beforeEach, describe, expect, it, vi } from "vitest";

const OWNER = "0x00000000000000000000000000000000000000aa" as Address;
const DEPOSIT = 20_000_000_000_000_000n;
const RESERVE = 1_000_000_000_000_000n;
const POOL = "0xca1e072236D231130059eeA6Bfceb7F4e9a1F0C3" as Address;

const world = {
  balance: 0n,
  reserve: RESERVE,
  signed: [] as { value: bigint; nonce?: number }[],
  rebroadcast: "sent" as "sent" | "dropped",
  /** Deposit transactions the chain reverted. */
  reverted: new Set<string>(),
};

vi.mock("../network", async () => {
  const { getNetworkConfig } = await import("@underpass/core");
  return { network: getNetworkConfig("mainnet") };
});
vi.mock("../pools", () => ({
  openPool: () => Promise.resolve({}),
  savePool: () => Promise.resolve(),
  findNote: () => Promise.resolve(undefined),
  poolNotes: () => Promise.resolve([]),
}));
vi.mock("../deposit", () => {
  type Store = {
    get: (n: string) => Promise<unknown>;
    put: (n: string, v: unknown) => Promise<void>;
  };
  return {
    loadDepositRecord: (v: Store, id: string) => v.get(`deposit/${id}`),
    prepareDeposit: async (v: Store, id: string, _p: unknown, value: bigint) => {
      const rec = {
        pendingNote: { commitment: "0x01", label: 7n, value: `0x${value.toString(16)}` },
        tx: { to: POOL, value: `0x${value.toString(16)}`, data: "0x" },
      };
      await v.put(`deposit/${id}`, rec);
      return rec;
    },
    recordDepositSent: async (v: Store, id: string, rec: object, txHash: Hex, rawTx?: Hex) => {
      const next = { ...rec, txHash, ...(rawTx ? { rawTx } : {}) };
      await v.put(`deposit/${id}`, next);
      return next;
    },
    settleDeposit: (_: unknown, rec: { txHash?: string }) =>
      Promise.resolve({
        state: rec.txHash && world.reverted.has(rec.txHash) ? "reverted" : "pending",
      }),
    restoreDepositSecret: () => Promise.resolve(false),
  };
});
vi.mock("./common", async (orig) => {
  const actual = await orig<typeof import("./common")>();
  return {
    ...actual,
    poolGasReserve: () => Promise.resolve(world.reserve),
    publicClient: {
      getBalance: () => Promise.resolve(world.balance),
      getTransactionCount: () => Promise.resolve(0),
    },
    signTransfer: (
      _k: unknown,
      _to: Address,
      value: bigint,
      _data?: Hex,
      fees: { nonce?: number } = {},
    ) => {
      world.signed.push({ value, ...(fees.nonce !== undefined ? { nonce: fees.nonce } : {}) });
      const n = world.signed.length;
      return Promise.resolve({
        hash: `0x${n.toString(16).padStart(64, "0")}` as Hex,
        raw: serializeTransaction({
          chainId: 56,
          to: POOL,
          value,
          nonce: fees.nonce ?? 0,
          gas: 21_000n,
          gasPrice: 1n,
        }),
      });
    },
    broadcast: () => Promise.resolve(),
    rebroadcast: () => Promise.resolve(world.rebroadcast),
    checkSignedSend: () =>
      Promise.resolve({
        recorded: true,
        receipt: "none",
        txNonce: 5,
        pendingNonce: 5,
        latestNonce: 5,
      }),
  };
});

const { advanceBridgeIn, cancelPayLink, createPayLink } = await import("./in");
const { retryTransfer } = await import("@underpass/core");
const { saveOneTimeKey, saveTransfer, loadTransfer } = await import("../transfers");
const { newOneTimeKey } = await import("../keys");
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
  world.balance = 0n;
  world.reserve = RESERVE;
  world.signed = [];
  world.rebroadcast = "sent";
  world.reverted = new Set();
});

describe("the pool deposit", () => {
  it("signs a dropped deposit again under its own nonce, not the node's", async () => {
    const id = "t-dropped" as TransferId;
    const key = newOneTimeKey();
    await saveOneTimeKey(vault, id, key);
    const raw = serializeTransaction({
      chainId: 56,
      to: POOL,
      value: DEPOSIT,
      nonce: 5,
      gas: 21_000n,
      gasPrice: 1n,
    });
    await vault.put(`deposit/${id}`, {
      pendingNote: { commitment: "0x01", label: 7n, value: "0x1" },
      tx: { to: POOL, value: `0x${DEPOSIT.toString(16)}`, data: "0x" },
      txHash: `0x${"ab".repeat(32)}`,
      rawTx: raw,
    });
    let t: InTransfer = createTransfer("in", "mainnet", id, Date.now(), {
      oneTimeBscAddress: key.address,
      noteValue: DEPOSIT.toString(),
    });
    for (const e of ["quote_accepted", "zec_sent", "swap_succeeded", "deposit_sent"] as const) {
      t = applyEvent(t, e, Date.now());
    }
    await saveTransfer(vault, t);
    world.rebroadcast = "dropped";
    const r = await advanceBridgeIn({ vault }, t);
    expect(world.signed).toEqual([{ value: DEPOSIT, nonce: 5 }]);
    expect(r.transfer.step).toBe("depositing");
    expect(r.transfer.facts.depositTx).toBe(`0x${"1".padStart(64, "0")}`);
  });
});

describe("a reverted pool deposit", () => {
  it("forgets the reverted transaction, so Try again signs a new deposit", async () => {
    const id = "t-reverted" as TransferId;
    const key = newOneTimeKey();
    await saveOneTimeKey(vault, id, key);
    const hash = `0x${"cd".repeat(32)}`;
    world.reverted.add(hash);
    await vault.put(`deposit/${id}`, {
      pendingNote: { commitment: "0x01", label: 7n, value: "0x1" },
      tx: { to: POOL, value: `0x${DEPOSIT.toString(16)}`, data: "0x" },
      txHash: hash,
    });
    let t: InTransfer = createTransfer("in", "mainnet", id, Date.now(), {
      oneTimeBscAddress: key.address,
      noteValue: DEPOSIT.toString(),
    });
    for (const e of ["quote_accepted", "zec_sent", "swap_succeeded", "deposit_sent"] as const) {
      t = applyEvent(t, e, Date.now(), e === "deposit_sent" ? { facts: { depositTx: hash } } : {});
    }
    await saveTransfer(vault, t);
    let r = await advanceBridgeIn({ vault }, t);
    expect(r.transfer.step).toBe("failed");
    expect(r.transfer.facts.depositReverted).toBe(true);
    const record = await vault.get<{ txHash?: string; tx: unknown }>(`deposit/${id}`);
    expect(record?.txHash).toBeUndefined();
    expect(record?.tx).toBeDefined();

    // Try again: a new deposit is signed, and the transfer no longer counts as reverted.
    const again = retryTransfer(r.transfer);
    await saveTransfer(vault, again);
    r = await advanceBridgeIn({ vault }, again);
    expect(world.signed).toHaveLength(1);
    expect(r.transfer.step).toBe("depositing");
    expect(r.transfer.facts.depositReverted).toBeUndefined();
    expect(r.transfer.facts.depositTx).not.toBe(hash);
  });
});

describe("a pay link", () => {
  it("waits for the whole payment, and can be cancelled while only part has arrived", async () => {
    const t = await createPayLink({ vault }, { depositWei: 2n * DEPOSIT });
    // More than the pool minimum, less than the link asked for.
    world.balance = DEPOSIT + RESERVE;
    const r = await advanceBridgeIn({ vault }, t);
    expect(r.transfer.step).toBe("requested");
    expect(r.detail).toMatch(/Part of the payment arrived/);
    const cancelled = await cancelPayLink({ vault }, t.id);
    expect(cancelled.step).toBe("cancelled");
  });

  it("refuses to cancel once the whole payment arrived", async () => {
    const t = await createPayLink({ vault }, { depositWei: DEPOSIT });
    world.balance = DEPOSIT + RESERVE;
    await expect(cancelPayLink({ vault }, t.id)).rejects.toThrow(/goes into the pool/);
  });

  it("never sits waiting when gas rose so far the pool minimum no longer fits", async () => {
    const t = await createPayLink({ vault }, { depositWei: DEPOSIT });
    world.balance = DEPOSIT + RESERVE;
    world.reserve = 2n * RESERVE;
    const paid = await advanceBridgeIn({ vault }, t);
    expect(paid.transfer.step).toBe("received");
    const r = await advanceBridgeIn({ vault }, paid.transfer);
    // Failed with the BNB on the one-time address: it can be recovered, or tried again.
    expect(r.transfer.step).toBe("failed");
    expect(world.signed).toEqual([]);
  });

  it("deposits nothing when gas rose past what the link set aside", async () => {
    const t = await createPayLink({ vault }, { depositWei: 2n * DEPOSIT });
    // The payer paid what the link asked; gas has doubled since.
    world.balance = 2n * DEPOSIT + RESERVE;
    world.reserve = 2n * RESERVE;
    const paid = await advanceBridgeIn({ vault }, t);
    expect(paid.transfer.step).toBe("received");
    const r = await advanceBridgeIn({ vault }, paid.transfer);
    expect(r.transfer.step).toBe("failed");
    expect(r.transfer.error).toMatch(/doesn't fit/);
    expect(world.signed).toEqual([]);
    expect((await loadTransfer(vault, t.id))?.step).toBe("failed");
  });
});
