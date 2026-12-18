import type { PendingNote } from "@0xbow/privacy-pools-v2-sdk";
import { TransactionReceiptNotFoundError } from "viem";
import { beforeEach, describe, expect, it, vi } from "vitest";

const receipts = new Map<string, { status: "success" | "reverted" }>();
vi.mock("./flows/common", () => ({
  publicClient: {
    getTransactionReceipt: ({ hash }: { hash: string }) => {
      const r = receipts.get(hash);
      if (hash === "0xdead") return Promise.reject(new Error("HTTP request failed."));
      return r
        ? Promise.resolve(r)
        : Promise.reject(new TransactionReceiptNotFoundError({ hash: hash as `0x${string}` }));
    },
  },
}));
vi.mock("./network", () => ({
  network: {
    privacyPools: {
      nativeAsset: "0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE",
      contracts: { entrypoint: "0x1111111111111111111111111111111111111111" },
    },
    unavailable: {},
  },
}));
vi.mock("./pools", () => ({ ensureKeystore: vi.fn(() => Promise.resolve([])) }));

const { checkPreparedDeposit, prepareDeposit, restoreDepositSecret, settleDeposit } =
  await import("./deposit");

const ENTRYPOINT = "0x1111111111111111111111111111111111111111" as const;
const VALUE = 20_000_000_000_000_000n; // 0.02 BNB

const note = (over: Record<string, unknown> = {}): PendingNote =>
  ({
    noteAddressHash: "0xaa",
    commitment: "0xC0FFEE",
    value: "0x470de4df820000",
    tokenId: "0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE",
    label: "0x1abe1",
    status: "PENDING",
    ownerAddress: "0x2222222222222222222222222222222222222222",
    noteSecret: "0x5ec",
    isOwned: true,
    depositSecret: "0xd5",
    ...over,
  }) as PendingNote;

const prepared = (over: Record<string, unknown> = {}) => ({
  pendingNote: note(),
  depositTx: { to: ENTRYPOINT, data: "0xdead" as const, value: "0x470de4df820000" as const },
  approvalTxs: [],
  ...over,
});

/** A pool session double: an account export the deposit code reads and rewrites. */
function fakePool(notes: { commitment: string; depositSecret?: string }[]) {
  let account = { notes, syncCursor: "0x0" };
  return {
    added: [] as unknown[],
    exportAccount: vi.fn(() => Promise.resolve(account)),
    importAccount: vi.fn((a: typeof account) => {
      account = a;
      return Promise.resolve();
    }),
    addNotes: vi.fn(function (this: { added: unknown[] }, p: unknown[]) {
      this.added.push(...p);
      return Promise.resolve();
    }),
    prepareDeposit: vi.fn(() => Promise.resolve(prepared())),
    get account() {
      return account;
    },
  };
}

/** The vault, as a map. */
function fakeVault() {
  const m = new Map<string, unknown>();
  return {
    m,
    get: <T>(k: string) => Promise.resolve(m.get(k) as T | undefined),
    put: (k: string, v: unknown) => {
      m.set(k, structuredClone(v));
      return Promise.resolve();
    },
  };
}

beforeEach(() => receipts.clear());

describe("checkPreparedDeposit", () => {
  it("accepts a native deposit to the entrypoint for the requested amount", () => {
    expect(() => checkPreparedDeposit(prepared(), ENTRYPOINT, VALUE)).not.toThrow();
  });
  it.each([
    [
      "another target",
      {
        depositTx: {
          to: "0x3333333333333333333333333333333333333333",
          data: "0x",
          value: "0x470de4df820000",
        },
      },
      /entrypoint/,
    ],
    ["another amount", { depositTx: { to: ENTRYPOINT, data: "0x", value: "0x1" } }, /amount/],
    ["a token approval", { approvalTxs: [{}] }, /approval/],
    ["a note someone else owns", { pendingNote: note({ isOwned: false }) }, /note/],
    [
      "a note without its deposit secret",
      { pendingNote: note({ depositSecret: undefined }) },
      /ragequit/,
    ],
  ])("refuses %s", (_, over, msg) => {
    expect(() => checkPreparedDeposit(prepared(over), ENTRYPOINT, VALUE)).toThrow(msg);
  });
});

describe("prepareDeposit", () => {
  it("saves the note before anything is sent, and prepares only once per transfer", async () => {
    const vault = fakeVault();
    const pool = fakePool([]);
    const a = await prepareDeposit(vault as never, "t1", pool as never, VALUE);
    expect(vault.m.get("deposit/t1")).toMatchObject({ pendingNote: { commitment: "0xC0FFEE" } });
    const b = await prepareDeposit(vault as never, "t1", pool as never, VALUE);
    expect(pool.prepareDeposit).toHaveBeenCalledTimes(1);
    expect(b).toEqual(a);
  });
});

describe("settleDeposit", () => {
  const record = { pendingNote: note(), tx: prepared().depositTx, txHash: "0xabc" as const };

  it("waits while nothing was sent or the receipt isn't in", async () => {
    const pool = fakePool([]);
    const unsent = { pendingNote: record.pendingNote, tx: record.tx };
    expect(await settleDeposit(pool as never, unsent)).toEqual({
      state: "pending",
    });
    expect(await settleDeposit(pool as never, record)).toEqual({ state: "pending" });
    expect(pool.addNotes).not.toHaveBeenCalled();
  });

  it("tells an RPC failure apart from a deposit that isn't mined yet", async () => {
    const pool = fakePool([]);
    const r = await settleDeposit(pool as never, { ...record, txHash: "0xdead" });
    expect(r).toEqual({ state: "pending", unreachable: true });
    expect(pool.addNotes).not.toHaveBeenCalled();
  });

  it("registers a deposit known to be mined without reading its receipt", async () => {
    const pool = fakePool([{ commitment: "0xc0ffee", depositSecret: "0xd5" }]);
    const r = await settleDeposit(pool as never, { ...record, txHash: "0xdead" }, { mined: true });
    expect(r.state).toBe("confirmed");
    expect(pool.added).toEqual([{ pendingNote: record.pendingNote, txHash: "0xdead" }]);
  });

  it("reports a reverted deposit without registering a note", async () => {
    receipts.set("0xabc", { status: "reverted" });
    const pool = fakePool([]);
    expect(await settleDeposit(pool as never, record)).toEqual({ state: "reverted" });
    expect(pool.addNotes).not.toHaveBeenCalled();
  });

  it("registers a mined deposit with its pending note and hash", async () => {
    receipts.set("0xabc", { status: "success" });
    const pool = fakePool([{ commitment: "0xc0ffee", depositSecret: "0xd5" }]);
    const r = await settleDeposit(pool as never, record);
    expect(pool.added).toEqual([{ pendingNote: record.pendingNote, txHash: "0xabc" }]);
    expect(r).toEqual({
      state: "confirmed",
      commitment: "0xC0FFEE",
      label: "0x1abe1",
      value: VALUE,
    });
  });
});

describe("restoreDepositSecret", () => {
  it("puts the secret back on a note discovery rebuilt without it", async () => {
    const pool = fakePool([{ commitment: "0xc0ffee" }, { commitment: "0xother" }]);
    expect(await restoreDepositSecret(pool as never, note())).toBe(true);
    expect(pool.account.notes).toEqual([
      { commitment: "0xc0ffee", depositSecret: "0xd5" },
      { commitment: "0xother" },
    ]);
  });
  it("leaves a note that already has it, or one this account doesn't hold", async () => {
    const has = fakePool([{ commitment: "0xc0ffee", depositSecret: "0xd5" }]);
    expect(await restoreDepositSecret(has as never, note())).toBe(false);
    const missing = fakePool([{ commitment: "0xother" }]);
    expect(await restoreDepositSecret(missing as never, note())).toBe(false);
    expect(has.importAccount).not.toHaveBeenCalled();
    expect(missing.importAccount).not.toHaveBeenCalled();
  });
});
