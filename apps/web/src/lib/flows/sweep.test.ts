/**
 * Recovering BNB left on a one-time address: recipient checks, the sign-save-send order, a
 * reload that finds the signed sweep, a sweep replaced by an earlier signing, and a revert.
 */
import {
  createTransfer,
  newTransferId,
  type SignedSendCheck,
  type Transfer,
} from "@underpass/core";
import { getAddress, type Address } from "viem";
import { beforeEach, describe, expect, it, vi } from "vitest";

const ONE_TIME = getAddress("0x00000000000000000000000000000000000000bb");
const FRESH = getAddress("0x00000000000000000000000000000000000000cc");
const CONTRACT = getAddress("0x00000000000000000000000000000000000000dd");

const world = {
  saved: [] as Transfer[],
  broadcasts: [] as string[],
  balance: 10_000_000_000_000_000n,
  pending: false,
  check: { recorded: false } as SignedSendCheck,
  receipt: "success" as "success" | "reverted" | null,
  rebroadcast: "sent" as "sent" | "dropped",
  nonces: [] as (number | undefined)[],
  receipts: {} as Record<string, "success" | "reverted">,
  broadcastFails: false,
  gas: 21_000n,
};

vi.mock("../transfers", () => ({
  loadOneTimeKey: () => Promise.resolve({ address: ONE_TIME, privateKey: "0x01" }),
  loadTransfers: () => Promise.resolve([]),
  saveTransfer: (_v: unknown, t: Transfer) => {
    world.saved.push(t);
    return Promise.resolve();
  },
}));
vi.mock("./exit", () => ({ exitKnown: () => ({ oneTimeAddresses: [ONE_TIME], contracts: [] }) }));
vi.mock("./common", () => ({
  NOT_SIGNED: { recorded: false },
  checkSignedSend: () => Promise.resolve(world.check),
  hasPendingTx: () => Promise.resolve(world.pending),
  transferGasReserve: () => Promise.resolve(21_000n * 1_000_000_000n),
  poolGasReserve: () => Promise.resolve(1_000_000_000_000_000n),
  signTransfer: (
    _k: unknown,
    to: Address,
    value: bigint,
    _data: unknown,
    fees: { nonce?: number } = {},
  ) => {
    world.nonces.push(fees.nonce);
    return Promise.resolve({ hash: `0x${"5".repeat(64)}`, raw: `0xraw-${to}-${String(value)}` });
  },
  rawNonce: () => 7,
  readGasPrice: () => Promise.resolve(1_000_000_000n),
  checkPlainSendGas: (gas: bigint) => {
    if (gas > 100_000n) throw new Error(`The node asked for ${gas.toString()} gas`);
    return gas;
  },
  broadcast: (raw: string) => {
    if (world.broadcastFails) return Promise.reject(new Error("network down"));
    world.broadcasts.push(raw);
    return Promise.resolve();
  },
  rebroadcast: () => Promise.resolve(world.rebroadcast),
  waitForReceipt: () =>
    world.receipt
      ? Promise.resolve({ status: world.receipt })
      : Promise.reject(new Error("timeout")),
  publicClient: {
    getBalance: () => Promise.resolve(world.balance),
    getGasPrice: () => Promise.resolve(1_000_000_000n),
    estimateGas: () => Promise.resolve(world.gas),
    getCode: ({ address }: { address: Address }) =>
      Promise.resolve(address === CONTRACT ? "0x6080" : undefined),
    getTransactionReceipt: ({ hash }: { hash: string }) => {
      const r = world.receipts[hash];
      return r ? Promise.resolve({ status: r }) : Promise.reject(new Error("not found"));
    },
  },
}));

const { extraOnOneTime, sweepExtra, sweepOneTime } = await import("./sweep");
const vault = { owner: getAddress("0x00000000000000000000000000000000000000aa") } as never;

function refunded(): Transfer {
  // A bridge out whose swap was refunded to the one-time address.
  const t = createTransfer("out", "mainnet", newTransferId(), 1);
  return { ...t, step: "refunded", facts: { ...t.facts, oneTimeBscAddress: ONE_TIME } } as Transfer;
}

beforeEach(() => {
  Object.assign(world, {
    saved: [],
    broadcasts: [],
    balance: 10_000_000_000_000_000n,
    pending: false,
    check: { recorded: false },
    receipt: "success",
    rebroadcast: "sent",
    nonces: [],
    receipts: {},
    broadcastFails: false,
    gas: 21_000n,
  });
});

describe("sweepOneTime", () => {
  it("refuses transfers with nothing to recover and bad recipients", async () => {
    const draft = createTransfer("out", "mainnet", newTransferId(), 1);
    await expect(sweepOneTime(vault, draft, FRESH)).rejects.toThrow(/Nothing on this/);
    const t = refunded();
    await expect(sweepOneTime(vault, t)).rejects.toThrow(/Enter a BNB Chain address/);
    await expect(sweepOneTime(vault, t, ONE_TIME)).rejects.toThrow();
    await expect(sweepOneTime(vault, t, CONTRACT)).rejects.toThrow(/contract/);
    expect(world.broadcasts).toEqual([]);
  });

  it("refuses a plain sweep the node says needs more than 100,000 gas", async () => {
    world.gas = 5_000_000n;
    await expect(sweepOneTime(vault, refunded(), FRESH)).rejects.toThrow(/5000000 gas/);
    expect(world.broadcasts).toEqual([]);
    expect(world.saved).toEqual([]);
  });

  it("waits while another send from the address is pending", async () => {
    world.pending = true;
    await expect(sweepOneTime(vault, refunded(), FRESH)).rejects.toThrow(/still pending/);
    expect(world.broadcasts).toEqual([]);
  });

  it("sends everything but the gas, saving the signed bytes before broadcasting", async () => {
    const r = await sweepOneTime(vault, refunded(), FRESH);
    expect(r.status).toBe("swept");
    expect(r.transfer.step).toBe("swept");
    const value = 10_000_000_000_000_000n - 21_000n * 1_000_000_000n;
    expect(world.broadcasts).toEqual([`0xraw-${FRESH}-${String(value)}`]);
    // The first save holds the signed sweep, and comes before the broadcast's result.
    expect(world.saved[0]?.facts.sweepTx).toBeDefined();
    expect(world.saved[0]?.facts.sweepRecipient).toBe(FRESH);
  });

  it("refuses when gas would take it all", async () => {
    world.balance = 21_000n * 1_000_000_000n;
    await expect(sweepOneTime(vault, refunded(), FRESH)).rejects.toThrow(/Nothing left/);
  });

  it("after a reload, tracks the signed sweep instead of signing again", async () => {
    const t = refunded();
    const signed = {
      ...t,
      facts: { ...t.facts, sweepTx: "0x1", sweepRawTx: "0x2", sweepRecipient: FRESH },
    };
    world.check = {
      recorded: true,
      receipt: "success",
      txNonce: 0,
      latestNonce: 1,
      pendingNonce: 1,
    } as SignedSendCheck;
    const r = await sweepOneTime(vault, signed);
    expect(r.status).toBe("swept");
    expect(world.broadcasts).toEqual([]);
  });

  it("signs again to the same recipient when the node dropped the old bytes", async () => {
    const t = refunded();
    const signed = {
      ...t,
      facts: { ...t.facts, sweepTx: "0x1", sweepRawTx: "0x2", sweepRecipient: FRESH },
    };
    world.check = {
      recorded: true,
      receipt: "none",
      txNonce: 0,
      latestNonce: 0,
      pendingNonce: 0,
    } as SignedSendCheck;
    world.rebroadcast = "dropped";
    // The dropped bytes may still sit in some node's mempool; the new ones keep their nonce.
    world.pending = true;
    const r = await sweepOneTime(vault, signed);
    expect(r.status).toBe("swept");
    expect(world.broadcasts).toHaveLength(1);
    expect(world.broadcasts[0]).toContain(FRESH);
    expect(world.nonces.at(-1)).toBe(7);
  });

  it("clears a reverted sweep so the next try signs afresh", async () => {
    const t = refunded();
    const signed = {
      ...t,
      facts: { ...t.facts, sweepTx: "0x1", sweepRawTx: "0x2", sweepRecipient: FRESH },
    };
    world.check = {
      recorded: true,
      receipt: "reverted",
      txNonce: 0,
      latestNonce: 1,
      pendingNonce: 1,
    } as SignedSendCheck;
    await expect(sweepOneTime(vault, signed)).rejects.toThrow(/reverted/);
    expect(world.saved.at(-1)?.facts.sweepTx).toBeUndefined();
    expect(world.saved.at(-1)?.facts.sweepRecipient).toBe(FRESH);
  });

  it("finishes when an earlier signing already emptied the address", async () => {
    const t = refunded();
    const signed = {
      ...t,
      facts: { ...t.facts, sweepTx: "0x1", sweepRawTx: "0x2", sweepRecipient: FRESH },
    };
    world.check = {
      recorded: true,
      receipt: "none",
      txNonce: 0,
      latestNonce: 1,
      pendingNonce: 1,
    } as SignedSendCheck;
    world.balance = 0n;
    const r = await sweepOneTime(vault, signed);
    expect(r.status).toBe("swept");
  });
});

describe("extra BNB on a bridge in's one-time address", () => {
  const DEPOSIT = `0x${"d".repeat(64)}`;
  function depositing(): Transfer {
    const t = createTransfer("in", "mainnet", newTransferId(), 1);
    return {
      ...t,
      step: "depositing",
      facts: { ...t.facts, oneTimeBscAddress: ONE_TIME, depositTx: DEPOSIT },
    } as Transfer;
  }

  it("offers nothing while the deposit is unmined, since the balance still holds it", async () => {
    expect(await extraOnOneTime(depositing())).toBeNull();
    world.receipts[DEPOSIT] = "success";
    const extra = await extraOnOneTime(depositing());
    // 0.01 BNB on the address, less the pool's gas reserve and one transfer's gas.
    expect(extra).toEqual({ amount: 9_000_000_000_000_000n - 21_000_000_000_000n, token: "BNB" });
  });

  it("offers the extra again when its sweep was never sent, and not while one is in flight", async () => {
    world.receipts[DEPOSIT] = "success";
    world.broadcastFails = true;
    await expect(sweepExtra(vault, depositing(), FRESH)).rejects.toThrow("network down");
    // The record was cleared, so nothing claims a sweep that never left.
    expect(world.saved.at(-1)?.facts.extraSweepTx).toBeUndefined();
    // A record left by a page that closed before broadcasting: no receipt, nothing pending.
    const lost = { ...depositing(), facts: { ...depositing().facts, extraSweepTx: "0xlost" } };
    expect(await extraOnOneTime(lost as Transfer)).not.toBeNull();
    world.pending = true;
    expect(await extraOnOneTime(lost as Transfer)).toBeNull();
    world.pending = false;
    world.receipts["0xlost"] = "success";
    expect(await extraOnOneTime(lost as Transfer)).toBeNull();
  });
});
