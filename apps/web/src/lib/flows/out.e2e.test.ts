/**
 * Bridge out end to end, against simulated services: the user's wallet, BNB Chain, the
 * Privacy Pools account, the ASP's snapshot, the relayer and 1Click. Every step reloads the
 * transfer from the vault first, as the background runner does after a page reload, so a fact
 * that a later step needs but nobody saved shows up here as a failure.
 */
import {
  applyEvent,
  needsSweep,
  CONFIDENTIAL_VERIFIER,
  ONE_CLICK_ASSETS,
  confidentialAccountId,
  type OutTransfer,
  privacyReceipt,
  type QuoteBody,
  CONFIDENTIAL_ZEC_MINTER,
  SPLIT_MIN_PART_ZAT,
  SPLIT_MIN_PART_WEI,
  shieldedPayoutAddress,
} from "@underpass/core";
import {
  bytesToHex,
  decodeFunctionData,
  encodeFunctionData,
  erc20Abi,
  hexToBytes,
  numberToHex,
  recoverMessageAddress,
  type Address,
  type Hex,
} from "viem";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ua from "../../../../../packages/core/src/fixtures/zcash-keys-ua-pair.json";
import zip316 from "../../../../../packages/core/src/fixtures/zip316-unified-address.json";

const NATIVE = "0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE";
const OWNER = "0x00000000000000000000000000000000000000AA" as Address;
const NOTE = 50_000_000_000_000_000n; // 0.05 BNB
const RELAYER_FEE = 100_000_000_000_000n;
const CONTRACT = "0x00000000000000000000000000000000000c0dE1" as Address;
const GAS_RESERVE = 2_000_000_000_000n;
const SWAP_IN = NOTE - RELAYER_FEE - GAS_RESERVE;
/** The estimate the user saw: the fake 1Click's rate. */
const EST = { zecOut: 650_000n, swapIn: SWAP_IN };
const HOUR = 3_600_000;
const USDT = "0x55d398326f99059fF775485246999027B3197955" as Address;
const PPUSDT = "0x6C17bE9c864254CA4b2d36223f31AdE94B4d64c2";
/** A 25 USDT bridge out: the note is shares, the unwrap pays a little less than went in. */
const USDT_IN = 25n * 10n ** 18n;
const SHARES = 24_800_000_000_000_000_000n;
const USDT_OUT_MIN = 24_900_000_000_000_000_000n;
const SHARE_FEE = 50_000_000_000_000_000n;
/** BNB the relayer tops a USDT withdrawal's recipient up with, for the token transfer's gas. */
const TOP_UP = 30_000_000_000_000n;

type Status = { status: string; amountOut?: bigint; payoutTxHash?: string };

/** Everything outside the browser, in one place the test can poke. */
const world = {
  /** The wallet RPC fails every receipt read. */
  rpcDown: false,
  receipts: new Map<Hex, "success" | "reverted">(),
  notes: new Map<string, { commitment: Hex; value: Hex; status: string; label?: string }>(),
  deposits: [] as { commitment: Hex; asset: string; timestamp: number; txHash: Hex }[],
  balances: new Map<string, bigint>(),
  usdt: new Map<string, bigint>(),
  /** USDT withdrawals the relayer made: recipient and whether it topped up gas. */
  usdtRelayed: [] as { recipient: Address; extraGas: boolean }[],
  forwarded: new Map<string, bigint>(),
  oneClick: new Map<string, Status>(),
  quotes: [] as QuoteBody[],
  relayed: [] as Address[],
  intents: [] as { payload: string; signature: string }[],
  relayError: undefined as Error | undefined,
  crashAfterSign: false,
  /** The forward's nonce: mined under another hash when true. */
  nonceTaken: false,
  /** The node refuses saved bytes as underpriced. */
  rebroadcastDrops: false,
  /** The user's wallet has a transaction the chain hasn't mined. */
  walletPending: false,
  nonce: 0,
  /** ZEC in the one-time key's Confidential Intents account; null when the read fails. */
  held: 650_000n as bigint | null,
};
let seq = 0;
const hex = (n: number, bytes = 32) => numberToHex(n, { size: bytes });

class NotSent extends Error {}

/** `secp256k1:<base58 r‖s‖v>` back to a 65-byte hex signature with v in 27/28. */
function erc191ToHex(sig: string): Hex {
  const ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
  let n = 0n;
  for (const c of sig.replace(/^secp256k1:/, "")) n = n * 58n + BigInt(ALPHABET.indexOf(c));
  const bytes = hexToBytes(numberToHex(n, { size: 65 }));
  bytes[64] = (bytes[64] ?? 0) + 27;
  return bytesToHex(bytes);
}

vi.mock("../env", () => ({ env: { NEXT_PUBLIC_ENABLE_HOLD: true } }));
vi.mock("../network", async () => ({
  network: { network: "mainnet", bsc: (await import("viem/chains")).bsc },
}));
vi.mock("../asp", () => ({
  loadPoolActivity: () => Promise.resolve({ deposits: world.deposits }),
  findDeposit: (a: { deposits: typeof world.deposits }, c: string) =>
    a.deposits.find((d) => d.commitment.toLowerCase() === c.toLowerCase()),
}));
vi.mock("../pools", () => ({
  // A pool with its own session copy of the notes (see sessionPool) answers from that copy.
  findNote: (p: { sessionNote?: (c: string) => unknown }, c: string) =>
    Promise.resolve(
      p.sessionNote ? p.sessionNote(c.toLowerCase()) : world.notes.get(c.toLowerCase()),
    ),
  poolNotes: (p: { exportAccount?: () => Promise<{ notes: unknown[] }> }) =>
    p.exportAccount
      ? p.exportAccount().then((a) => a.notes)
      : Promise.resolve([...world.notes.values()]),
  savePool: async (
    p: { exportAccount?: () => Promise<unknown> },
    v: { store: { put: (n: string, x: unknown) => Promise<void> }; name: string },
  ) => {
    if (p.exportAccount) await v.store.put(v.name, await p.exportAccount());
  },
}));
vi.mock("../deposit", () => {
  type Rec = {
    pendingNote: { commitment: Hex; label: bigint; value: Hex };
    tx: { to: Address; value: Hex; data: Hex };
    txHash?: Hex;
  };
  type Store = {
    get: (n: string) => Promise<unknown>;
    put: (n: string, v: unknown) => Promise<void>;
  };
  const load = (v: Store, id: string) => v.get(`deposit/${id}`) as Promise<Rec | undefined>;
  return {
    loadDepositRecord: load,
    prepareDeposit: async (v: Store, id: string, _p: unknown, value: bigint) => {
      const existing = await load(v, id);
      if (existing) return existing;
      const rec: Rec = {
        pendingNote: { commitment: hex(++seq), label: 7n, value: numberToHex(value) },
        tx: {
          to: "0xca1e072236D231130059eeA6Bfceb7F4e9a1F0C3",
          value: numberToHex(value),
          data: "0x",
        },
      };
      await v.put(`deposit/${id}`, rec);
      return rec;
    },
    prepareUsdtDepositRecord: async (v: Store, id: string, _p: unknown, budget: bigint) => {
      const existing = await load(v, id);
      if (existing) return existing;
      const rec = {
        pendingNote: { commitment: hex(++seq), label: 7n, value: numberToHex(SHARES) },
        tx: { to: "0x9929Ad2Edc2E0B5D59C3f5b2910812D0c8b84E16", value: "0x0", data: "0xdeposit" },
        usdt: {
          approvals: [{ to: USDT, value: "0x0", data: "0xapprove" }],
          maxIn: budget.toString(),
        },
      };
      await v.put(`deposit/${id}`, rec);
      return rec;
    },
    recordDepositSent: async (v: Store, id: string, rec: Rec, txHash: Hex) => {
      const next = { ...rec, txHash };
      await v.put(`deposit/${id}`, next);
      return next;
    },
    settleDeposit: (_: unknown, rec: Rec, opts: { mined?: boolean } = {}) => {
      if (!opts.mined && world.rpcDown) {
        return Promise.resolve({ state: "pending", unreachable: true });
      }
      const r = opts.mined ? "success" : rec.txHash && world.receipts.get(rec.txHash);
      if (!r) return Promise.resolve({ state: "pending" });
      if (r === "reverted") return Promise.resolve({ state: "reverted" });
      const n = rec.pendingNote;
      world.notes.set(n.commitment.toLowerCase(), {
        commitment: n.commitment,
        value: n.value,
        status: "PENDING",
      });
      return Promise.resolve({
        state: "confirmed",
        commitment: n.commitment,
        label: n.label.toString(),
        value: BigInt(n.value),
      });
    },
    restoreDepositSecret: () => Promise.resolve(false),
  };
});
vi.mock("../withdraw", () => ({
  prepareRelayedWithdraw: (
    _: unknown,
    note: { commitment: Hex; value: Hex },
    recipient: Address,
    _life: number,
    partAmount?: bigint,
  ) =>
    Promise.resolve({
      option: { recipient, commitment: note.commitment, partAmount },
      amount: partAmount ?? BigInt(note.value) - RELAYER_FEE,
      fee: RELAYER_FEE,
      expiresAt: Date.now() + 60_000,
    }),
  stillRelayable: (p: { expiresAt: number }) => Date.now() < p.expiresAt,
  failedBeforeRelay: (e: unknown) => e instanceof NotSent,
}));
vi.mock("../yield", () => ({
  prepareRelayedUsdtWithdraw: (
    _: unknown,
    note: { value: Hex },
    recipient: Address,
    opts: { extraGas: boolean },
  ) =>
    Promise.resolve({
      relayParams: { recipient, extraGas: opts.extraGas },
      changePendingNotes: [],
      fee: SHARE_FEE,
      minUsdtOut: USDT_OUT_MIN,
      quotedUsdtOut: USDT_OUT_MIN + 10n ** 16n,
      expiresAt: Date.now() + 60_000,
      noteValue: BigInt(note.value),
    }),
  yieldStillRelayable: (p: { expiresAt: number }) => Date.now() < p.expiresAt,
  relayUsdtWithdraw: (
    _: unknown,
    p: { relayParams: { recipient: Address; extraGas: boolean }; quotedUsdtOut: bigint },
  ) => {
    const active = [...world.notes.values()].find((n) => n.status === "ACTIVE");
    if (!active) return Promise.reject(new Error("no active note"));
    active.status = "SPENT";
    const to = p.relayParams.recipient.toLowerCase();
    world.usdt.set(to, (world.usdt.get(to) ?? 0n) + p.quotedUsdtOut);
    if (p.relayParams.extraGas) world.balances.set(to, (world.balances.get(to) ?? 0n) + TOP_UP);
    world.usdtRelayed.push(p.relayParams);
    return Promise.resolve({ status: true, txHash: hex(8000 + world.usdtRelayed.length) });
  },
  usdtBalance: (a: Address) => Promise.resolve(world.usdt.get(a.toLowerCase()) ?? 0n),
  usdtAllowance: () => Promise.resolve(0n),
  usdtTransfer: (to: Address, amount: bigint) => ({
    token: USDT,
    data: encodeFunctionData({ abi: erc20Abi, functionName: "transfer", args: [to, amount] }),
  }),
}));
vi.mock("../oneclick", () => {
  class OneClickError extends Error {
    constructor(
      message: string,
      readonly retryable: boolean,
    ) {
      super(message);
    }
  }
  return {
    OneClickError,
    getQuote: (body: QuoteBody) => {
      world.quotes.push(body);
      const depositAddress = `0x${String(world.quotes.length).padStart(40, "d")}`;
      // A ZEC-to-ZEC payout loses 1Click's fee; 650,000 held pays 600,000, as on a live quote.
      const amountOut =
        body.originAsset === ONE_CLICK_ASSETS.zec ? BigInt(body.amount) - 50_000n : 650_000n;
      world.oneClick.set(depositAddress.toLowerCase(), { status: "PENDING_DEPOSIT" });
      return Promise.resolve({
        depositAddress,
        amountOut,
        // 1Click's guaranteed minimum at the 1% slippage Underpass asks for.
        minAmountOut: (amountOut * 99n) / 100n,
        deadline: new Date(Date.now() + HOUR).toISOString(),
      });
    },
    getStatus: (addr: string) =>
      Promise.resolve(world.oneClick.get(addr.toLowerCase()) ?? { status: "PENDING_DEPOSIT" }),
    submitDepositTx: () => Promise.resolve(),
    generatePayoutIntent: (depositAddress: string, signerId: string) => {
      const amount = world.quotes.at(-1)?.amount ?? "0";
      return Promise.resolve(
        JSON.stringify({
          verifying_contract: CONFIDENTIAL_VERIFIER,
          signer_id: signerId,
          deadline: new Date(Date.now() + HOUR).toISOString(),
          nonce: "Vij2xgDhEPMXQM52vu4q8xj0MkyeVys1JCQXExqr5PI=", // 32 bytes, as 1Click sends
          intents: [
            {
              intent: "transfer",
              receiver_id: depositAddress,
              tokens: { [`imt:${CONFIDENTIAL_ZEC_MINTER}:${ONE_CLICK_ASSETS.zec}`]: amount },
            },
          ],
        }),
      );
    },
    submitPayoutIntent: (payload: string, signature: string) => {
      world.intents.push({ payload, signature });
      const receiver = (JSON.parse(payload) as { intents: { receiver_id: string }[] }).intents[0]!
        .receiver_id;
      world.oneClick.set(receiver.toLowerCase(), { status: "PROCESSING" });
      return Promise.resolve(hex(9000 + world.intents.length));
    },
  };
});
vi.mock("../confidential", async (orig) => {
  const actual = await orig<typeof import("../confidential")>();
  return {
    ...actual,
    readHeldZec: () =>
      world.held === null
        ? Promise.reject(new Error("1Click did not return the private balance (HTTP 502)."))
        : Promise.resolve(world.held),
  };
});
vi.mock("./common", async (orig) => {
  const actual = await orig<typeof import("./common")>();
  const client = {
    getBalance: ({ address }: { address: Address }) =>
      Promise.resolve(world.balances.get(address.toLowerCase()) ?? 0n),
    waitForTransactionReceipt: () => Promise.resolve({ status: "success" }),
    // The reserve is two plain transfers at today's price (see transferGasReserve).
    getGasPrice: () => Promise.resolve(GAS_RESERVE / 2n / 21_000n),
    getTransactionReceipt: ({ hash }: { hash: Hex }) => {
      const status = world.receipts.get(hash);
      return status ? Promise.resolve({ status }) : Promise.reject(new Error("not found"));
    },
    getTransactionCount: ({ blockTag }: { blockTag: string }) =>
      Promise.resolve(blockTag === "pending" && world.walletPending ? 8 : 7),
    getCode: ({ address }: { address: Address }) =>
      Promise.resolve(address.toLowerCase() === CONTRACT.toLowerCase() ? "0x6080" : undefined),
  };
  return {
    ...actual,
    publicClient: client,
    walletPublicClient: client,
    transferGasReserve: () => Promise.resolve(GAS_RESERVE),
    signTransfer: (key: { address: Address }, to: Address, value: bigint, data?: Hex) => {
      const raw = `0x${JSON.stringify({ from: key.address, to, value: value.toString(), data })
        .split("")
        .map((c) => c.charCodeAt(0).toString(16).padStart(2, "0"))
        .join("")}` as Hex;
      return Promise.resolve({ hash: hex(5000 + world.nonce++), raw });
    },
    broadcast: (raw: Hex) => {
      if (world.crashAfterSign) throw new Error("tab closed");
      const tx = JSON.parse(Buffer.from(raw.slice(2), "hex").toString()) as {
        from: string;
        to: string;
        value: string;
        data?: Hex;
      };
      const from = tx.from.toLowerCase();
      const v = BigInt(tx.value);
      if (tx.data) {
        // A token transfer: USDT moves, and only gas comes out of the BNB.
        const { args } = decodeFunctionData({ abi: erc20Abi, data: tx.data });
        const [dest, amount] = args as [Address, bigint];
        world.usdt.set(from, (world.usdt.get(from) ?? 0n) - amount);
        world.usdt.set(dest.toLowerCase(), (world.usdt.get(dest.toLowerCase()) ?? 0n) + amount);
        world.balances.set(from, (world.balances.get(from) ?? 0n) - GAS_RESERVE / 20n);
        return Promise.resolve();
      }
      world.balances.set(from, (world.balances.get(from) ?? 0n) - v - GAS_RESERVE / 2n);
      world.forwarded.set(
        tx.to.toLowerCase(),
        (world.forwarded.get(tx.to.toLowerCase()) ?? 0n) + v,
      );
      return Promise.resolve();
    },
    rebroadcast: () => Promise.resolve(world.rebroadcastDrops ? "dropped" : "sent"),
    checkSignedSend: (_from: Address, hash: Hex) =>
      Promise.resolve({
        recorded: true,
        receipt: world.receipts.get(hash) ?? "none",
        txNonce: 0,
        pendingNonce: world.nonceTaken ? 1 : 0,
        latestNonce: world.nonceTaken ? 1 : 0,
      }),
  };
});

const {
  acceptLowQuote,
  advanceBridgeOut,
  canGoFast,
  canStopForward,
  canStopQuote,
  hasWaitingPart,
  resumeQuoteOut,
  stopForwardOut,
  stopQuoteOut,
  stopStep,
  discardDraftOut,
  canGoStandard,
  goFast,
  goStandard,
  ragequitOut,
  draftMayHaveDeposited,
  resumeDraftDeposit,
  reviveDiscardedDeposits,
  startBridgeOut,
  takeBackSplitRest,
  withdrawOutTo,
  EXIT_GRACE_MS,
} = await import("./out");
const { loadOneTimeKey, loadTransfer, loadTransfers, saveTransfer } = await import("../transfers");
type Vault = import("../vault").Vault;

/** The vault's interface over a plain map, with values copied in and out like IndexedDB. */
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

function fakePool() {
  return {
    discoverNotes: vi.fn(() => Promise.resolve()),
    relayWithdraw: vi.fn(
      (option: { recipient: Address; commitment?: Hex; partAmount?: bigint }) => {
        const active = option.commitment
          ? world.notes.get(option.commitment.toLowerCase())
          : [...world.notes.values()].find((n) => n.status === "ACTIVE");
        if (active?.status !== "ACTIVE") return Promise.reject(new Error("no active note"));
        // The relayer may land the withdrawal and still fail to answer.
        active.status = "SPENT";
        const to = option.recipient.toLowerCase();
        const paid = option.partAmount ?? BigInt(active.value) - RELAYER_FEE;
        world.balances.set(to, (world.balances.get(to) ?? 0n) + paid);
        // A partial withdrawal leaves the rest in the pool as a change note of the same label.
        const change = BigInt(active.value) - paid - RELAYER_FEE;
        if (option.partAmount !== undefined && change > 0n) {
          const c = hex(600_000 + world.relayed.length);
          world.notes.set(c.toLowerCase(), {
            commitment: c,
            value: numberToHex(change),
            status: "ACTIVE",
            ...(active.label ? { label: active.label } : {}),
          });
        }
        world.relayed.push(option.recipient);
        if (world.relayError) return Promise.reject(world.relayError);
        return Promise.resolve({ status: true, txHash: hex(7000 + world.relayed.length) });
      },
    ),
    rageQuit: vi.fn(() => Promise.resolve({ status: true, txHash: hex(990_099) })),
  };
}

type SessionNote = { commitment: Hex; value: Hex; status: string };

/**
 * A pool that, like the SDK, keeps its own copy of the notes: discovery copies what the ASP
 * and the chain say (`world.notes`), and the vault holds whatever copy was last saved.
 */
function sessionPool() {
  let session = new Map<string, SessionNote>();
  return Object.assign(fakePool(), {
    discoverNotes: vi.fn(() => {
      session = new Map([...world.notes].map(([k, n]) => [k, { ...n }]));
      return Promise.resolve();
    }),
    exportAccount: () => Promise.resolve({ notes: [...session.values()] }),
    importAccount: (a: { notes: SessionNote[] }) => {
      session = new Map(a.notes.map((n) => [n.commitment.toLowerCase(), { ...n }]));
      return Promise.resolve();
    },
    sessionNote: (c: string) => session.get(c),
  });
}

let vault: Vault;
let pool: ReturnType<typeof fakePool>;
const ctx = () => ({ vault, pool: pool as never, owner: OWNER });

/** One background-runner tick, starting from what the vault holds, as after a reload. */
async function tick(id: string) {
  const t = (await loadTransfer(vault, id)) as OutTransfer;
  return advanceBridgeOut(ctx(), t);
}

/** Lets the deposit land on-chain and the ASP approve it, with a gate that is already open. */
async function depositedAndApproved(hold = false, estimate = EST, standard = false) {
  const send = vi.fn((tx: { value: Hex }) => {
    const h = hex(1000 + seq);
    world.receipts.set(h, "success");
    expect(BigInt(tx.value)).toBe(NOTE);
    return Promise.resolve(h);
  });
  const t = await startBridgeOut(
    ctx(),
    { amountWei: NOTE, zcashRecipient: ua.full, hold, estimate, standard },
    send,
  );
  expect(send).toHaveBeenCalledTimes(1);
  expect(t.step).toBe("awaiting_asp");
  const commitment = t.facts.noteCommitment as Hex;
  const nowSec = Math.floor(Date.now() / 1000);
  world.deposits.push({
    commitment,
    asset: NATIVE,
    timestamp: nowSec - 40 * 3600,
    txHash: t.facts.depositTx as Hex,
  });
  return { t, commitment, nowSec };
}

function addLaterDeposits(n: number, at: number) {
  for (let i = 0; i < n; i++) {
    world.deposits.push({
      commitment: hex(100_000 + i),
      asset: NATIVE,
      timestamp: at + i + 1,
      txHash: hex(200_000 + i),
    });
  }
}

beforeEach(() => {
  vault = memoryVault();
  pool = fakePool();
  world.receipts.clear();
  world.rpcDown = false;
  world.notes.clear();
  world.deposits = [];
  world.balances.clear();
  world.usdt.clear();
  world.usdtRelayed = [];
  world.forwarded.clear();
  world.oneClick.clear();
  world.quotes = [];
  world.relayed = [];
  world.intents = [];
  world.relayError = undefined;
  world.crashAfterSign = false;
  world.walletPending = false;
  world.nonceTaken = false;
  world.rebroadcastDrops = false;
  world.held = 650_000n;
});
afterEach(() => {
  vi.useRealTimers();
});

describe("bridge out, end to end", () => {
  it("splits the withdrawal into parts of random size, each its own swap, to several addresses", async () => {
    const shielded = zip316.vectors
      .filter((v) => v.orchard_raw_addr !== null || v.sapling_raw_addr !== null)
      .map((v) => {
        try {
          return shieldedPayoutAddress(v.unified_addr, "mainnet");
        } catch {
          return null;
        }
      })
      .filter((a): a is string => a !== null);
    const to = [...new Set(shielded)].slice(0, 2);
    expect(to).toHaveLength(2);
    const send = vi.fn(() => {
      const h = hex(1000 + seq);
      world.receipts.set(h, "success");
      return Promise.resolve(h);
    });
    const t = await startBridgeOut(
      ctx(),
      {
        amountWei: NOTE,
        zcashRecipient: "",
        estimate: EST,
        split: { parts: 3, recipients: to },
      },
      send,
    );
    expect(t.facts.splitParts).toBe(3);
    const commitment = t.facts.noteCommitment as Hex;
    world.notes.get(commitment.toLowerCase())!.label = "7";
    world.notes.get(commitment.toLowerCase())!.status = "ACTIVE";
    const nowSec = Math.floor(Date.now() / 1000);
    world.deposits.push({
      commitment,
      asset: NATIVE,
      timestamp: nowSec - 40 * 3600,
      txHash: t.facts.depositTx as Hex,
    });
    addLaterDeposits(5, nowSec - 30 * 3600);
    await saveTransfer(vault, {
      ...(await loadTransfer(vault, t.id))!,
      facts: { ...t.facts, releaseDelaySeconds: 60 },
    } as OutTransfer);

    let r = await tick(t.id); // awaiting_asp -> gated
    expect(r.transfer.step).toBe("gated");
    r = await tick(t.id);
    expect(r.transfer.step).toBe("splitting");
    const plan = r.transfer.facts.splitPlan!;
    expect(plan).toHaveLength(3);
    for (const a of to) expect(plan.some((p) => p.to === a)).toBe(true);
    // No part may leave yet while ragequit is gone and the plan is in place.
    expect(canGoFast(r.transfer)).toBe(false);

    const runPart = async (index: number) => {
      // The parent makes the part, at its time.
      const parent = (await loadTransfer(vault, t.id)) as OutTransfer;
      await saveTransfer(vault, {
        ...parent,
        facts: {
          ...parent.facts,
          splitPlan: parent.facts.splitPlan!.map((p, i) =>
            i === 0 ? { ...p, at: Date.now() - 1 } : p,
          ),
        },
      });
      r = await tick(t.id);
      const id = `${t.id}-part${String(index)}`;
      expect(r.transfer.facts.splitChildren).toContain(id);
      // The runner only advances transfers it knows: the step hands it the new part.
      expect(r.created?.map((c) => c.id)).toEqual([id]);
      // While the part is on the pool the next one waits.
      r = await tick(t.id);
      expect(r.detail).toMatch(new RegExp(`Part ${String(index)} of 3 is leaving the pool`));
      let p = await tick(id); // quoting -> swapping
      expect(p.transfer.step).toBe("swapping");
      p = await tick(id); // forward
      const deposit = p.transfer.facts.oneClickDepositAddress!.toLowerCase();
      world.receipts.set(p.transfer.facts.forwardTx as Hex, "success");
      world.oneClick.set(deposit, { status: "SUCCESS", payoutTxHash: `zec-part-${String(index)}` });
      p = await tick(id);
      expect(p.transfer.step).toBe("delivered");
      return p.transfer;
    };
    const parts = [await runPart(1), await runPart(2), await runPart(3)];
    r = await tick(t.id);
    expect(r.transfer.step).toBe("split");

    // Every part went to its own one-time address, paid a planned address, and no withdrawal
    // matched the deposit.
    expect(new Set(world.relayed.map((a) => a.toLowerCase())).size).toBe(3);
    for (const p of parts) {
      expect(to).toContain(p.facts.zcashRecipient);
      expect(p.facts.splitOf).toBe(t.id);
    }
    expect(parts[0]!.facts.splitAmount).toBeDefined();
    expect(parts[1]!.facts.splitAmount).toBeDefined();
    expect(parts[2]!.facts.splitAmount).toBeUndefined();
    for (const p of parts.slice(0, 2)) {
      expect(BigInt(p.facts.splitAmount!)).toBeGreaterThanOrEqual(SPLIT_MIN_PART_WEI);
    }
    const out = [...world.forwarded.values()];
    expect(out).toHaveLength(3);
    for (const v of out) expect(v).not.toBe(NOTE - RELAYER_FEE - GAS_RESERVE);
    // What left the pool adds up to the note less three relayer fees.
    const withdrawn = out.reduce((a, b) => a + b, 0n) + 3n * GAS_RESERVE;
    expect(withdrawn).toBe(NOTE - 3n * RELAYER_FEE);
    expect(privacyReceipt(parts[1]!).rows.map((x) => x.event)).toContain(
      "Relayed withdrawal, part 2 of 3",
    );
  });

  it("refuses a split the amount can't carry, or for USDT, before anything is signed", async () => {
    const send = vi.fn(() => Promise.resolve(hex(1)));
    await expect(
      startBridgeOut(
        ctx(),
        {
          amountWei: 2n * 10n ** 16n,
          zcashRecipient: "",
          estimate: EST,
          split: { parts: 5, recipients: [ua.full] },
        },
        send,
      ),
    ).rejects.toThrow(/at most 3 parts/);
    await expect(
      startBridgeOut(
        ctx(),
        {
          amountWei: NOTE,
          zcashRecipient: "",
          estimate: EST,
          split: { parts: 2, recipients: [ua.full, ua.shieldedOnly] },
        },
        send,
      ),
    ).rejects.toThrow(/only once/);
    await expect(
      startBridgeOut(
        ctx(),
        {
          amountWei: USDT_IN,
          zcashRecipient: "",
          estimate: EST,
          payToken: "USDT",
          split: { parts: 2, recipients: [ua.full] },
        },
        send,
      ),
    ).rejects.toThrow(/for BNB/);
    expect(send).not.toHaveBeenCalled();
  });

  it("withdraws what is left of a split to a wallet between parts", async () => {
    const send = vi.fn(() => {
      const h = hex(1000 + seq);
      world.receipts.set(h, "success");
      return Promise.resolve(h);
    });
    const t = await startBridgeOut(
      ctx(),
      {
        amountWei: NOTE,
        zcashRecipient: "",
        estimate: EST,
        split: { parts: 2, recipients: [ua.full] },
      },
      send,
    );
    const commitment = t.facts.noteCommitment as Hex;
    world.notes.get(commitment.toLowerCase())!.label = "7";
    world.notes.get(commitment.toLowerCase())!.status = "ACTIVE";
    const nowSec = Math.floor(Date.now() / 1000);
    world.deposits.push({
      commitment,
      asset: NATIVE,
      timestamp: nowSec - 40 * 3600,
      txHash: t.facts.depositTx as Hex,
    });
    addLaterDeposits(5, nowSec - 30 * 3600);
    await saveTransfer(vault, {
      ...(await loadTransfer(vault, t.id))!,
      facts: { ...t.facts, releaseDelaySeconds: 60 },
    } as OutTransfer);
    await tick(t.id);
    let r = await tick(t.id);
    expect(r.transfer.step).toBe("splitting");
    r = await tick(t.id); // part 1 made (its time is now)
    const part = `${t.id}-part1`;
    // A part whose withdrawal may be on its way blocks the withdrawal.
    const made = (await loadTransfer(vault, part)) as OutTransfer;
    await saveTransfer(vault, { ...made, step: "withdrawing" });
    await expect(withdrawOutTo(ctx(), r.transfer, OWNER)).rejects.toThrow(/leaving the pool/);
    await saveTransfer(vault, made);
    await tick(part); // part 1 leaves the pool
    const wallet = "0x00000000000000000000000000000000000000bb" as Address;
    const done = await withdrawOutTo(
      ctx(),
      (await loadTransfer(vault, t.id)) as OutTransfer,
      wallet,
    );
    expect(done.step).toBe("withdrawn");
    expect(world.relayed.at(-1)).toBe(wallet);
    // The change note went, not the deposit's own (already spent) note.
    expect(done.facts.splitNote).not.toBe(commitment);
  });

  it("takes the rest of a split back publicly, once no part is on its way out", async () => {
    const send = vi.fn(() => {
      const h = hex(2000 + seq);
      world.receipts.set(h, "success");
      return Promise.resolve(h);
    });
    const t = await startBridgeOut(
      ctx(),
      {
        amountWei: NOTE,
        zcashRecipient: "",
        estimate: EST,
        split: { parts: 2, recipients: [ua.full] },
      },
      send,
    );
    const commitment = t.facts.noteCommitment as Hex;
    world.notes.get(commitment.toLowerCase())!.label = "7";
    world.notes.get(commitment.toLowerCase())!.status = "ACTIVE";
    const nowSec = Math.floor(Date.now() / 1000);
    world.deposits.push({
      commitment,
      asset: NATIVE,
      timestamp: nowSec - 40 * 3600,
      txHash: t.facts.depositTx as Hex,
    });
    addLaterDeposits(5, nowSec - 30 * 3600);
    await saveTransfer(vault, {
      ...(await loadTransfer(vault, t.id))!,
      facts: { ...t.facts, releaseDelaySeconds: 60 },
    } as OutTransfer);
    await tick(t.id);
    await tick(t.id);
    const r = await tick(t.id); // part 1 made
    expect(r.transfer.step).toBe("splitting");
    // A part whose withdrawal may be on its way blocks taking the rest back.
    const made = (await loadTransfer(vault, `${t.id}-part1`)) as OutTransfer;
    await saveTransfer(vault, { ...made, step: "withdrawing" });
    await expect(ragequitOut(ctx(), r.transfer)).rejects.toThrow(/leaving the pool/);
    await saveTransfer(vault, made);
    await tick(`${t.id}-part1`);
    const back = await ragequitOut(ctx(), (await loadTransfer(vault, t.id)) as OutTransfer);
    expect(back.step).toBe("exited");
    // The change note went back, not the deposit's own (already spent) note.
    const calls = vi.mocked(pool.rageQuit).mock.calls as unknown as [{ commitment: string }][];
    expect(calls.at(-1)?.[0].commitment.toLowerCase()).not.toBe(commitment.toLowerCase());
  });
  it("goes from a wallet deposit to shielded ZEC, with only the user's first signature", async () => {
    const { t, commitment, nowSec } = await depositedAndApproved();
    expect(t.facts.zcashRecipient).toBe(ua.shieldedOnly);

    // The ASP hasn't reviewed it yet.
    let r = await tick(t.id);
    expect(r.transfer.step).toBe("awaiting_asp");
    expect(r.waitMs).toBeGreaterThan(0);

    world.notes.get(commitment.toLowerCase())!.status = "ACTIVE";
    r = await tick(t.id);
    expect(r.transfer.step).toBe("gated");

    // Only 2 of the 5 later deposits: the gate stays shut and says why.
    addLaterDeposits(2, nowSec - 25 * 3600);
    r = await tick(t.id);
    expect(r.transfer.step).toBe("gated");
    expect(r.detail).toContain("2 of 5 later deposits");

    addLaterDeposits(3, nowSec - 20 * 3600);
    r = await tick(t.id);
    expect(r.transfer.step).toBe("quoting");
    expect(r.transfer.facts.laterDepositsAtSpend).toBeGreaterThanOrEqual(5);

    // Quote and relayed withdrawal, in one go.
    r = await tick(t.id);
    expect(r.transfer.step).toBe("swapping");
    const key = await loadOneTimeKey(vault, t.id);
    expect(key).toBeDefined();
    expect(world.relayed).toEqual([key!.address]);
    expect(world.relayed[0]!.toLowerCase()).not.toBe(OWNER.toLowerCase());
    const q = world.quotes[0]!;
    expect(q.recipient).toBe(ua.shieldedOnly);
    expect(q.recipientType).toBe("DESTINATION_CHAIN");
    expect(q.refundTo).toBe(key!.address);
    expect(BigInt(q.amount)).toBe(NOTE - RELAYER_FEE - GAS_RESERVE);
    expect(r.transfer.facts.oneTimeBscAddress).toBe(key!.address);

    // Forward from the one-time address to 1Click's deposit address.
    r = await tick(t.id);
    const deposit = r.transfer.facts.oneClickDepositAddress!.toLowerCase();
    expect(r.transfer.facts.forwardTx).toBeDefined();
    expect(world.forwarded.get(deposit)).toBe(NOTE - RELAYER_FEE - GAS_RESERVE);
    world.receipts.set(r.transfer.facts.forwardTx as Hex, "success");

    world.oneClick.set(deposit, { status: "PROCESSING" });
    r = await tick(t.id);
    expect(r.transfer.step).toBe("swapping");
    expect(r.detail).toBe("1Click: processing");

    world.oneClick.set(deposit, { status: "SUCCESS", payoutTxHash: "zec-tx-1" });
    r = await tick(t.id);
    expect(r.transfer.step).toBe("delivered");
    expect(r.transfer.facts.zcashTx).toBe("zec-tx-1");
    expect(r.waitMs).toBeUndefined();
    // Only ever forwarded once.
    expect([...world.forwarded.values()]).toHaveLength(1);
  });

  it("holds on the private shard, then pays out with an intent only the one-time key signs", async () => {
    const { t, commitment, nowSec } = await depositedAndApproved(true);
    expect(t.facts.holdRequested).toBe(true);
    world.notes.get(commitment.toLowerCase())!.status = "ACTIVE";
    addLaterDeposits(5, nowSec - 20 * 3600);
    await tick(t.id); // gated
    await tick(t.id); // quoting
    let r = await tick(t.id); // withdraw
    expect(r.transfer.step).toBe("swapping");
    const key = (await loadOneTimeKey(vault, t.id))!;
    const account = confidentialAccountId(key.address);
    expect(world.quotes[0]!.recipient).toBe(account);
    expect(world.quotes[0]!.recipientType).toBe("CONFIDENTIAL_INTENTS");

    r = await tick(t.id); // forward
    world.receipts.set(r.transfer.facts.forwardTx as Hex, "success");
    world.oneClick.set(r.transfer.facts.oneClickDepositAddress!.toLowerCase(), {
      status: "SUCCESS",
      amountOut: 650_000n,
    });
    vi.useFakeTimers({ now: Date.now(), toFake: ["Date"] });
    r = await tick(t.id);
    expect(r.transfer.step).toBe("holding");
    const wait = r.transfer.facts.payoutAt! - Date.now();
    expect(wait).toBeGreaterThanOrEqual(2 * HOUR - 1000);
    expect(wait).toBeLessThanOrEqual(12 * HOUR);

    r = await tick(t.id);
    expect(r.transfer.step).toBe("holding");
    expect(r.detail).toContain("Held on NEAR's private shard");
    expect(world.intents).toHaveLength(0);

    vi.setSystemTime(r.transfer.facts.payoutAt! + 1000);
    // A balance that can't be read is waited out, never guessed at.
    world.held = null;
    r = await tick(t.id);
    expect(r.transfer.step).toBe("holding");
    expect(r.detail).toMatch(/Can't read the private account/);
    expect(world.intents).toHaveLength(0);
    world.held = 650_000n;
    r = await tick(t.id);
    expect(r.transfer.step).toBe("paying_out");
    expect(world.intents).toHaveLength(1);
    const payout = world.quotes[1]!;
    expect(payout.recipient).toBe(ua.shieldedOnly);
    expect(payout.amount).toBe("650000");
    const signer = await recoverMessageAddress({
      message: world.intents[0]!.payload,
      signature: erc191ToHex(world.intents[0]!.signature),
    });
    expect(signer).toBe(key.address);

    // A reload while the payout is in flight tracks it; it never signs a second intent.
    r = await tick(t.id);
    expect(r.transfer.step).toBe("paying_out");
    expect(world.intents).toHaveLength(1);

    world.oneClick.set(r.transfer.facts.payoutDepositAddress!.toLowerCase(), {
      status: "SUCCESS",
      payoutTxHash: "zec-tx-2",
    });
    r = await tick(t.id);
    expect(r.transfer.step).toBe("delivered");
    expect(r.transfer.facts.zcashTx).toBe("zec-tx-2");
  });

  it("keeps a held payout's first due time through a refund, and what each quote promised", async () => {
    const { t, commitment, nowSec } = await depositedAndApproved(true);
    world.notes.get(commitment.toLowerCase())!.status = "ACTIVE";
    addLaterDeposits(5, nowSec - 20 * 3600);
    await tick(t.id);
    await tick(t.id);
    let r = await tick(t.id);
    r = await tick(t.id);
    world.receipts.set(r.transfer.facts.forwardTx as Hex, "success");
    world.oneClick.set(r.transfer.facts.oneClickDepositAddress!.toLowerCase(), {
      status: "SUCCESS",
      amountOut: 650_000n,
    });
    vi.useFakeTimers({ now: Date.now(), toFake: ["Date"] });
    r = await tick(t.id);
    expect(r.transfer.step).toBe("holding");
    const due = r.transfer.facts.payoutAt!;
    vi.setSystemTime(due + 1000);
    r = await tick(t.id);
    expect(r.transfer.step).toBe("paying_out");
    expect(r.transfer.facts.payoutQuotedOut).toBe("600000");
    world.oneClick.set(r.transfer.facts.payoutDepositAddress!.toLowerCase(), {
      status: "REFUNDED",
    });
    r = await tick(t.id);
    expect(r.transfer.step).toBe("holding");
    // The retry is due again in minutes, but the wait for a rate still counts from the first.
    expect(r.transfer.facts.payoutAt).toBeGreaterThan(due);
    expect(r.transfer.facts.holdSince).toBe(due);
  });

  it("ends a split release when one part has to take everything left", async () => {
    const { t, commitment, nowSec } = await depositedAndApproved(true);
    world.notes.get(commitment.toLowerCase())!.status = "ACTIVE";
    addLaterDeposits(5, nowSec - 20 * 3600);
    await tick(t.id);
    await tick(t.id);
    let r = await tick(t.id);
    r = await tick(t.id);
    world.receipts.set(r.transfer.facts.forwardTx as Hex, "success");
    world.oneClick.set(r.transfer.facts.oneClickDepositAddress!.toLowerCase(), {
      status: "SUCCESS",
      amountOut: SPLIT_MIN_PART_ZAT * 30n,
    });
    vi.useFakeTimers({ now: Date.now(), toFake: ["Date"] });
    r = await tick(t.id);
    expect(r.transfer.facts.payoutParts!.length).toBeGreaterThanOrEqual(2);
    // Less arrived than planned: too little for more than one part.
    world.held = SPLIT_MIN_PART_ZAT + 1n;
    vi.setSystemTime(r.transfer.facts.payoutAt! + 1000);
    r = await tick(t.id);
    expect(BigInt(world.quotes.at(-1)!.amount)).toBe(world.held);
    world.oneClick.set(r.transfer.facts.payoutDepositAddress!.toLowerCase(), {
      status: "SUCCESS",
      payoutTxHash: "zec-all",
    });
    r = await tick(t.id);
    expect(r.transfer.step).toBe("delivered");
    expect(r.transfer.facts.payoutParts).toBeUndefined();
  });

  it("releases a large hold in parts of random size, each signed by the one-time key", async () => {
    const { t, commitment, nowSec } = await depositedAndApproved(true);
    world.notes.get(commitment.toLowerCase())!.status = "ACTIVE";
    addLaterDeposits(5, nowSec - 20 * 3600);
    await tick(t.id); // gated
    await tick(t.id); // quoting
    let r = await tick(t.id); // withdraw
    r = await tick(t.id); // forward
    world.receipts.set(r.transfer.facts.forwardTx as Hex, "success");
    const HELD = SPLIT_MIN_PART_ZAT * 30n;
    world.oneClick.set(r.transfer.facts.oneClickDepositAddress!.toLowerCase(), {
      status: "SUCCESS",
      amountOut: HELD,
    });
    vi.useFakeTimers({ now: Date.now(), toFake: ["Date"] });
    r = await tick(t.id);
    expect(r.transfer.step).toBe("holding");
    const plan = r.transfer.facts.payoutParts!;
    expect(plan.length).toBeGreaterThanOrEqual(2);
    expect(r.transfer.facts.payoutAt).toBe(plan[0]!.at);
    expect((await tick(t.id)).detail).toMatch(/part 1 of [23] in about/);

    world.held = HELD;
    const paid: bigint[] = [];
    for (let part = 0; part < plan.length; part++) {
      vi.setSystemTime(r.transfer.facts.payoutAt! + 1000);
      r = await tick(t.id);
      expect(r.transfer.step).toBe("paying_out");
      expect(world.intents).toHaveLength(part + 1);
      const amount = BigInt(world.quotes.at(-1)!.amount);
      paid.push(amount);
      // No part is the whole hold until the last one, which takes all that is left.
      if (part < plan.length - 1) expect(amount).toBeLessThan(world.held!);
      else expect(amount).toBe(world.held);
      world.held = world.held! - amount;
      world.oneClick.set(r.transfer.facts.payoutDepositAddress!.toLowerCase(), {
        status: "SUCCESS",
        payoutTxHash: `zec-part-${String(part + 1)}`,
      });
      r = await tick(t.id);
      if (part < plan.length - 1) {
        expect(r.transfer.step).toBe("holding");
        expect(r.transfer.facts.payoutsDone).toHaveLength(part + 1);
        expect(r.transfer.facts.payoutDepositAddress).toBeUndefined();
        expect(r.transfer.facts.payoutAt!).toBeGreaterThan(Date.now());
      }
    }
    expect(r.transfer.step).toBe("delivered");
    expect(paid.reduce((a, b) => a + b, 0n)).toBe(HELD);
    expect(new Set(paid.map(String)).size).toBe(paid.length);
    const done = r.transfer.facts.payoutsDone!;
    expect(done.map((p) => p.zcashTx)).toEqual(plan.map((_, i) => `zec-part-${String(i + 1)}`));
    expect(r.transfer.facts.payoutParts).toBeUndefined();
    // Each part signed by the one-time key that owns the private account.
    const key = (await loadOneTimeKey(vault, t.id))!;
    for (const intent of world.intents) {
      const signer = await recoverMessageAddress({
        message: intent.payload,
        signature: erc191ToHex(intent.signature),
      });
      expect(signer).toBe(key.address);
    }
  });

  it("tracks a payout whose submit errored after 1Click took it, instead of signing again", async () => {
    const { t, commitment, nowSec } = await depositedAndApproved(true);
    world.notes.get(commitment.toLowerCase())!.status = "ACTIVE";
    addLaterDeposits(5, nowSec - 20 * 3600);
    await tick(t.id);
    await tick(t.id);
    let r = await tick(t.id);
    r = await tick(t.id);
    world.receipts.set(r.transfer.facts.forwardTx as Hex, "success");
    world.oneClick.set(r.transfer.facts.oneClickDepositAddress!.toLowerCase(), {
      status: "SUCCESS",
      amountOut: 650_000n,
    });
    vi.useFakeTimers({ now: Date.now(), toFake: ["Date"] });
    r = await tick(t.id);
    vi.setSystemTime(r.transfer.facts.payoutAt! + 1000);

    // 1Click accepts the intent, then the response is lost.
    const oneclick = await import("../oneclick");
    const submit = vi.spyOn(oneclick, "submitPayoutIntent");
    submit.mockImplementationOnce(async (payload, signature) => {
      world.intents.push({ payload, signature });
      const receiver = (JSON.parse(payload) as { intents: { receiver_id: string }[] }).intents[0]!
        .receiver_id;
      world.oneClick.set(receiver.toLowerCase(), { status: "PROCESSING" });
      throw new Error("network error");
    });
    r = await tick(t.id);
    expect(r.transfer.step).toBe("failed");
    expect(r.transfer.facts.payoutDepositAddress).toBeDefined();

    const { applyEvent } = await import("@underpass/core");
    r = await advanceBridgeOut(ctx(), applyEvent(r.transfer, "retry", Date.now()));
    expect(r.transfer.step).toBe("paying_out");
    expect(world.intents).toHaveLength(1);
    submit.mockRestore();
  });

  it("finds a withdrawal that landed although the relayer call failed, and doesn't pay twice", async () => {
    const { t, commitment, nowSec } = await depositedAndApproved();
    world.notes.get(commitment.toLowerCase())!.status = "ACTIVE";
    addLaterDeposits(5, nowSec - 20 * 3600);
    await tick(t.id);
    await tick(t.id);
    world.relayError = new Error("socket hang up");
    let r = await tick(t.id);
    expect(r.transfer.step).toBe("withdrawing");

    world.relayError = undefined;
    r = await tick(t.id);
    expect(r.transfer.step).toBe("swapping");
    expect(world.relayed).toHaveLength(1);
    expect(world.quotes).toHaveLength(1);
  });

  it("goes back through the gate when the withdrawal never reached the relayer", async () => {
    const { t, commitment, nowSec } = await depositedAndApproved();
    const note = world.notes.get(commitment.toLowerCase())!;
    note.status = "ACTIVE";
    addLaterDeposits(5, nowSec - 20 * 3600);
    await tick(t.id);
    await tick(t.id);
    pool.relayWithdraw.mockImplementationOnce(() => Promise.reject(new NotSent("quote expired")));
    let r = await tick(t.id);
    expect(r.transfer.step).toBe("gated");
    expect(note.status).toBe("ACTIVE");

    r = await tick(t.id);
    expect(r.transfer.step).toBe("quoting");
    r = await tick(t.id);
    expect(r.transfer.step).toBe("swapping");
    // The retry reuses the same one-time address.
    expect(new Set(world.relayed.map((a) => a.toLowerCase())).size).toBe(1);
  });

  it("goes on to the swap when a withdrawal it gave up on lands late", async () => {
    const { t, commitment, nowSec } = await depositedAndApproved();
    const note = world.notes.get(commitment.toLowerCase())!;
    note.status = "ACTIVE";
    addLaterDeposits(5, nowSec - 20 * 3600);
    await tick(t.id);
    await tick(t.id);
    // The relay call errors without saying whether the withdrawal went out, and nothing lands.
    pool.relayWithdraw.mockImplementationOnce(() => Promise.reject(new Error("socket hang up")));
    let r = await tick(t.id);
    expect(r.transfer.step).toBe("withdrawing");
    vi.useFakeTimers({ now: Date.now() + 11 * 60_000, toFake: ["Date"] });
    r = await tick(t.id);
    expect(r.transfer.step).toBe("gated");
    // Then it lands after all.
    note.status = "SPENT";
    const addr = r.transfer.facts.oneTimeBscAddress!.toLowerCase();
    world.balances.set(addr, BigInt(r.transfer.facts.amountIn!));
    const relays = pool.relayWithdraw.mock.calls.length;
    r = await tick(t.id);
    if (r.transfer.step === "quoting") r = await tick(t.id);
    expect(r.transfer.step).toBe("swapping");
    expect(pool.relayWithdraw.mock.calls.length).toBe(relays);
  });

  it("waits a random delay after the gate opens, so the withdrawal's time can't be computed", async () => {
    const { t, commitment, nowSec } = await depositedAndApproved();
    expect(t.facts.releaseDelaySeconds).toBeGreaterThanOrEqual(3600);
    expect(t.facts.releaseDelaySeconds).toBeLessThan(12 * 3600);
    world.notes.get(commitment.toLowerCase())!.status = "ACTIVE";
    // The crowd filled up 10 minutes ago, well past the 24 h minimum age.
    addLaterDeposits(5, nowSec - 600);
    await tick(t.id); // gated
    let r = await tick(t.id);
    expect(r.transfer.step).toBe("gated");
    expect(r.detail).toMatch(/random time/);
    expect(world.quotes).toHaveLength(0);
    // Once the delay is over it goes.
    await saveTransfer(vault, {
      ...r.transfer,
      facts: { ...r.transfer.facts, releaseDelaySeconds: 300 },
    });
    r = await tick(t.id);
    expect(r.transfer.step).toBe("quoting");
  });

  it("quotes again before forwarding to a deposit address that has expired", async () => {
    const { t, commitment, nowSec } = await depositedAndApproved();
    world.notes.get(commitment.toLowerCase())!.status = "ACTIVE";
    addLaterDeposits(5, nowSec - 20 * 3600);
    await tick(t.id); // gated
    await tick(t.id); // quoting
    let r = await tick(t.id); // withdraw
    expect(r.transfer.step).toBe("swapping");
    const first = r.transfer.facts.oneClickDepositAddress!;
    const amount = r.transfer.facts.amountIn;
    // The withdrawal took so long that the first deposit address is about to expire.
    const stale = {
      ...r.transfer,
      facts: { ...r.transfer.facts, oneClickDeadline: new Date(Date.now() + 60_000).toISOString() },
    };
    await saveTransfer(vault, stale);
    r = await tick(t.id);
    expect(r.transfer.facts.oneClickDepositAddress).not.toBe(first);
    expect(r.transfer.facts.amountIn).toBe(amount);
    expect(r.transfer.facts.forwardTx).toBeUndefined();
    expect(world.forwarded.size).toBe(0);
    expect(world.quotes).toHaveLength(2);
    expect(world.quotes[1]!.refundTo).toBe(r.transfer.facts.oneTimeBscAddress);
    r = await tick(t.id);
    expect(r.transfer.facts.forwardTx).toBeDefined();
    expect(world.forwarded.get(r.transfer.facts.oneClickDepositAddress!.toLowerCase())).toBe(
      BigInt(amount!),
    );
  });

  it("holds the funds when the re-quote before the forward is below the user's floor", async () => {
    const { t, commitment, nowSec } = await depositedAndApproved();
    world.notes.get(commitment.toLowerCase())!.status = "ACTIVE";
    addLaterDeposits(5, nowSec - 20 * 3600);
    await tick(t.id); // gated
    await tick(t.id); // quoting
    let r = await tick(t.id); // withdraw
    expect(r.transfer.step).toBe("swapping");
    const first = r.transfer.facts.oneClickDepositAddress!;
    // The first deposit address is about to expire, and the rate has since fallen far below
    // the floor the user agreed to.
    await saveTransfer(vault, {
      ...r.transfer,
      facts: {
        ...r.transfer.facts,
        oneClickDeadline: new Date(Date.now() + 60_000).toISOString(),
        minZecPerBnb: (10n ** 30n).toString(),
      },
    });
    r = await tick(t.id);
    expect(r.transfer.step).toBe("swapping");
    expect(r.transfer.facts.lowQuoteOut).toBeDefined();
    expect(r.transfer.facts.oneClickDepositAddress).toBe(first);
    expect(world.forwarded.size).toBe(0);
    // The user accepts the lower rate; the next re-quote goes ahead and the forward follows.
    const accepted = await acceptLowQuote(vault, r.transfer);
    expect(accepted.facts.lowQuoteOut).toBeUndefined();
    r = await tick(t.id);
    expect(r.transfer.facts.oneClickDepositAddress).not.toBe(first);
    r = await tick(t.id);
    expect(r.transfer.facts.forwardTx).toBeDefined();
  });

  it("re-sends the saved forward after a crash between signing and sending", async () => {
    const { t, commitment, nowSec } = await depositedAndApproved();
    world.notes.get(commitment.toLowerCase())!.status = "ACTIVE";
    addLaterDeposits(5, nowSec - 20 * 3600);
    await tick(t.id);
    await tick(t.id);
    await tick(t.id);
    world.crashAfterSign = true;
    let r = await tick(t.id);
    expect(r.transfer.step).toBe("failed");
    const saved = (await loadTransfer(vault, t.id)) as OutTransfer;
    expect(saved.facts.forwardTx).toBeDefined();
    expect(saved.facts.forwardRawTx).toBeDefined();
    expect(world.forwarded.size).toBe(0);

    // The user taps Retry; the runner finds the signed bytes and rebroadcasts them.
    world.crashAfterSign = false;
    const { applyEvent } = await import("@underpass/core");
    r = await advanceBridgeOut(ctx(), applyEvent(r.transfer, "retry", Date.now()));
    expect(r.transfer.step).toBe("swapping");
    expect(r.detail).toBe("Sent the forward again");
    expect(r.transfer.facts.forwardTx).toBe(saved.facts.forwardTx);
  });

  it("follows an earlier forward that a node mined after it was signed again", async () => {
    const { t, commitment, nowSec } = await depositedAndApproved();
    world.notes.get(commitment.toLowerCase())!.status = "ACTIVE";
    addLaterDeposits(5, nowSec - 20 * 3600);
    await tick(t.id);
    await tick(t.id);
    await tick(t.id);
    // The first forward is signed and sent, then a node calls it underpriced.
    world.crashAfterSign = true;
    let r = await tick(t.id);
    const first = (await loadTransfer(vault, t.id)) as OutTransfer;
    const firstHash = first.facts.forwardTx as Hex;
    const firstDeposit = first.facts.oneClickDepositAddress!;
    world.crashAfterSign = false;
    world.rebroadcastDrops = true;
    r = await advanceBridgeOut(ctx(), applyEvent(r.transfer, "retry", Date.now()));
    expect(r.transfer.facts.forwardTx).toBeUndefined();
    expect(r.transfer.facts.priorForwards).toEqual([`${firstHash}|${firstDeposit}|`]);

    // Signed again, this time to a fresh deposit address (as after a requote).
    world.rebroadcastDrops = false;
    const requoted = {
      ...r.transfer,
      facts: { ...r.transfer.facts, oneClickDepositAddress: `0x${"e".repeat(40)}` },
    };
    await saveTransfer(vault, requoted);
    r = await tick(t.id);
    expect(r.transfer.facts.forwardTx).not.toBe(firstHash);

    // But the first one is what mined.
    world.receipts.set(firstHash, "success");
    world.nonceTaken = true;
    r = await tick(t.id);
    expect(r.detail).toMatch(/earlier forward landed/);
    expect(r.transfer.facts.oneClickDepositAddress).toBe(firstDeposit);
    expect(r.transfer.facts.forwardTx).toBe(firstHash);
  });

  it("follows a dropped forward that a node mined before it could be signed again", async () => {
    const { t, commitment, nowSec } = await depositedAndApproved();
    world.notes.get(commitment.toLowerCase())!.status = "ACTIVE";
    addLaterDeposits(5, nowSec - 20 * 3600);
    await tick(t.id);
    await tick(t.id);
    await tick(t.id);
    world.crashAfterSign = true;
    let r = await tick(t.id);
    const first = (await loadTransfer(vault, t.id)) as OutTransfer;
    const firstHash = first.facts.forwardTx as Hex;
    const firstDeposit = first.facts.oneClickDepositAddress!;
    world.crashAfterSign = false;
    world.rebroadcastDrops = true;
    r = await advanceBridgeOut(ctx(), applyEvent(r.transfer, "retry", Date.now()));
    expect(r.transfer.facts.forwardTx).toBeUndefined();
    world.rebroadcastDrops = false;

    // Another node mines the dropped bytes before the next pass signs again.
    world.receipts.set(firstHash, "success");
    world.oneClick.set(firstDeposit.toLowerCase(), { status: "PROCESSING" });
    const signedBefore = world.nonce;
    r = await tick(t.id);
    expect(world.nonce).toBe(signedBefore);
    expect(r.transfer.step).toBe("swapping");
    expect(world.forwarded.size).toBe(0);

    // 1Click pays out on the address that forward went to.
    world.oneClick.set(firstDeposit.toLowerCase(), { status: "SUCCESS" });
    r = await tick(t.id);
    expect(world.nonce).toBe(signedBefore);
    expect(r.transfer.step).not.toBe("swapping");
  });

  it("ends in refunded when 1Click refunds the one-time address", async () => {
    const { t, commitment, nowSec } = await depositedAndApproved();
    world.notes.get(commitment.toLowerCase())!.status = "ACTIVE";
    addLaterDeposits(5, nowSec - 20 * 3600);
    await tick(t.id);
    await tick(t.id);
    await tick(t.id);
    let r = await tick(t.id);
    world.receipts.set(r.transfer.facts.forwardTx as Hex, "success");
    world.oneClick.set(r.transfer.facts.oneClickDepositAddress!.toLowerCase(), {
      status: "REFUNDED",
    });
    r = await tick(t.id);
    expect(r.transfer.step).toBe("refunded");
  });

  it("keeps waiting when the pool can't be read, instead of stopping", async () => {
    const { t, commitment } = await depositedAndApproved();
    pool.discoverNotes.mockRejectedValueOnce(
      new Error(
        "Note discovery scan failed: Event log fetch failed: Request exceeds defined limit.",
      ),
    );
    let r = await tick(t.id);
    expect(r.transfer.step).toBe("awaiting_asp");
    expect(r.waitMs).toBe(2 * 60_000);
    expect(r.detail).toContain("Trying again");
    expect(((await loadTransfer(vault, t.id)) as OutTransfer).step).toBe("awaiting_asp");

    world.notes.get(commitment.toLowerCase())!.status = "ACTIVE";
    r = await tick(t.id);
    expect(r.transfer.step).toBe("gated");
  });

  it("waits longer each time the pool keeps failing to read", async () => {
    const { t } = await depositedAndApproved();
    pool.discoverNotes.mockRejectedValue(new Error("Request exceeds defined limit."));
    const waits: number[] = [];
    for (let i = 0; i < 6; i++) waits.push((await tick(t.id)).waitMs ?? 0);
    expect(waits.map((w) => w / 60_000)).toEqual([2, 4, 8, 16, 30, 30]);
    // One good read ends the run.
    pool.discoverNotes.mockResolvedValue(undefined);
    await tick(t.id);
    pool.discoverNotes.mockRejectedValueOnce(new Error("Request exceeds defined limit."));
    expect((await tick(t.id)).waitMs).toBe(2 * 60_000);
  });

  it("stops at rejected when the ASP withdraws its approval during the gate", async () => {
    const { t, commitment, nowSec } = await depositedAndApproved();
    world.notes.get(commitment.toLowerCase())!.status = "ACTIVE";
    let r = await tick(t.id);
    expect(r.transfer.step).toBe("gated");
    addLaterDeposits(5, nowSec - 20 * 3600);
    world.notes.get(commitment.toLowerCase())!.status = "REJECTED";
    r = await tick(t.id);
    expect(r.transfer.step).toBe("rejected");
    expect(world.quotes).toHaveLength(0);
  });

  it("spends a note the ASP approved although the vault's saved copy still says pending", async () => {
    pool = sessionPool();
    const { t, commitment, nowSec } = await depositedAndApproved();
    const note = world.notes.get(commitment.toLowerCase());
    if (!note) throw new Error("no note");
    // The copy saved at deposit time, before the approval.
    await vault.put(`pool/${OWNER.toLowerCase()}`, { notes: [{ ...note, status: "PENDING" }] });
    note.status = "ACTIVE";
    addLaterDeposits(5, nowSec - 20 * 3600);
    let r = await tick(t.id);
    for (let i = 0; i < 6 && ["awaiting_asp", "gated", "quoting"].includes(r.transfer.step); i++) {
      r = await tick(t.id);
    }
    expect(r.transfer.error).toBeUndefined();
    expect(world.relayed).toHaveLength(1);
    expect(r.transfer.step).not.toBe("quoting");
  });

  it("waits instead of failing when the note still reads as pending at the withdrawal", async () => {
    pool = sessionPool();
    const { t, commitment, nowSec } = await depositedAndApproved();
    const note = world.notes.get(commitment.toLowerCase());
    if (!note) throw new Error("no note");
    note.status = "ACTIVE";
    addLaterDeposits(5, nowSec - 20 * 3600);
    let r = await tick(t.id);
    for (let i = 0; i < 6 && r.transfer.step !== "quoting"; i++) r = await tick(t.id);
    expect(r.transfer.step).toBe("quoting");
    // The ASP's list briefly loses the approval.
    note.status = "PENDING";
    r = await tick(t.id);
    expect(r.transfer.step).toBe("quoting");
    expect(r.transfer.error).toBeUndefined();
    expect(r.detail).toMatch(/Confirming the ASP's approval/);
    expect(world.relayed).toHaveLength(0);
    note.status = "ACTIVE";
    r = await tick(t.id);
    expect(world.relayed).toHaveLength(1);
  });

  it("ragequits while still waiting for the ASP, and not once the withdrawal is under way", async () => {
    const { t } = await depositedAndApproved();
    const back = await ragequitOut(ctx(), (await loadTransfer(vault, t.id)) as OutTransfer);
    expect(back.step).toBe("exited");
    expect(back.facts.ragequitTx).toBe(hex(990_099));
    expect(pool.rageQuit).toHaveBeenCalledTimes(1);

    // A second tap, with the answer lost (the vault still says waiting), finds the note
    // exited and sends nothing.
    world.notes.get(t.facts.noteCommitment!.toLowerCase())!.status = "EXITED";
    const lost: OutTransfer = { ...(back as OutTransfer), step: "awaiting_asp" };
    await saveTransfer(vault, lost);
    const again = await ragequitOut(ctx(), lost);
    expect(again.step).toBe("exited");
    expect(pool.rageQuit).toHaveBeenCalledTimes(1);

    const late = { ...(back as OutTransfer), step: "swapping" as const };
    await saveTransfer(vault, late);
    await expect(ragequitOut(ctx(), late)).rejects.toThrow(/no transition/);
    expect(pool.rageQuit).toHaveBeenCalledTimes(1);
  });

  it("withdraws privately to another wallet once approved, warning first while the crowd is small", async () => {
    const { t, commitment, nowSec } = await depositedAndApproved();
    const elsewhere = "0x00000000000000000000000000000000000FE11a" as Address;

    // Before the ASP approves, only the depositing wallet can take it back.
    await expect(
      withdrawOutTo(ctx(), (await loadTransfer(vault, t.id)) as OutTransfer, elsewhere),
    ).rejects.toThrow(/hasn't approved/);
    expect(pool.relayWithdraw).not.toHaveBeenCalled();

    world.notes.get(commitment.toLowerCase())!.status = "ACTIVE";
    let r = await tick(t.id);
    expect(r.transfer.step).toBe("gated");
    addLaterDeposits(2, nowSec - 20 * 3600);

    // A contract can't be paid, and a small crowd needs the user's say-so.
    await expect(withdrawOutTo(ctx(), r.transfer, CONTRACT)).rejects.toThrow(/contract/);
    await expect(withdrawOutTo(ctx(), r.transfer, elsewhere)).rejects.toThrow(/Few deposits/);
    expect(pool.relayWithdraw).not.toHaveBeenCalled();

    const done = await withdrawOutTo(ctx(), r.transfer, elsewhere, { force: true });
    expect(done.step).toBe("withdrawn");
    expect(done.facts.exitRecipient).toBe(elsewhere);
    expect(done.facts.exitTx).toBe(hex(7001));
    expect(done.facts.laterDepositsAtSpend).toBe(2);
    expect(world.relayed).toEqual([elsewhere]);
    expect(world.balances.get(elsewhere.toLowerCase())).toBe(NOTE - RELAYER_FEE);
    // Nothing was quoted or sent to 1Click, and the runner leaves it alone.
    expect(world.quotes).toHaveLength(0);
    r = await tick(t.id);
    expect(r.transfer.step).toBe("withdrawn");
    expect(pool.relayWithdraw).toHaveBeenCalledTimes(1);
  });

  it("goes as soon as the ASP approves in fast mode, and the receipt says the crowd was small", async () => {
    const { t, commitment } = await depositedAndApproved();
    let r = await tick(t.id);
    expect(r.transfer.step).toBe("awaiting_asp");
    expect(canGoFast(r.transfer)).toBe(true);
    const fast = await goFast(vault, r.transfer as OutTransfer);
    expect(fast.facts.fastMode).toBe(true);
    expect(canGoFast(fast)).toBe(false);
    await expect(goFast(vault, fast)).rejects.toThrow(/can't switch/);

    world.notes.get(commitment.toLowerCase())!.status = "ACTIVE";
    r = await tick(t.id);
    expect(r.transfer.step).toBe("gated");
    // No later deposits and minutes old: fast mode goes anyway.
    r = await tick(t.id);
    expect(r.transfer.step).toBe("quoting");
    expect(r.transfer.facts.laterDepositsAtSpend).toBe(0);
    const receipt = privacyReceipt(r.transfer);
    expect(receipt.weak).toBe(true);
    expect(receipt.summary).toMatch(/You chose speed/);
  });

  it("leaves after one later deposit and its random wait under the standard rule", async () => {
    const { t, commitment, nowSec } = await depositedAndApproved(false, EST, true);
    expect(t.facts.standardWait).toBe(true);
    expect(t.facts.releaseDelaySeconds).toBeGreaterThanOrEqual(3_600);
    expect(t.facts.releaseDelaySeconds).toBeLessThanOrEqual(6 * 3_600);
    world.notes.get(commitment.toLowerCase())!.status = "ACTIVE";
    await tick(t.id);

    // Old enough, but nobody has deposited since: it stays.
    let r = await tick(t.id);
    expect(r.transfer.step).toBe("gated");
    expect(r.detail).toContain("0 of 1 later deposit");

    // Someone has, a minute ago: only the random wait is left.
    addLaterDeposits(1, nowSec - 60);
    r = await tick(t.id);
    expect(r.transfer.step).toBe("gated");
    expect(r.detail).toMatch(/Leaves at a random time/);

    world.deposits.pop();
    addLaterDeposits(1, nowSec - 7 * 3600);
    r = await tick(t.id);
    expect(r.transfer.step).toBe("quoting");
    expect(r.transfer.facts.laterDepositsAtSpend).toBe(1);
    expect(privacyReceipt(r.transfer).weak).toBe(false);
  });

  it("moves a waiting transfer from the full rule to the standard one only when asked", async () => {
    const { t, commitment, nowSec } = await depositedAndApproved();
    world.notes.get(commitment.toLowerCase())!.status = "ACTIVE";
    addLaterDeposits(1, nowSec - 20 * 3600);
    await tick(t.id);
    let r = await tick(t.id);
    expect(r.transfer.step).toBe("gated");
    expect(r.detail).toContain("1 of 5 later deposits");

    expect(canGoStandard(r.transfer)).toBe(true);
    const moved = await goStandard(vault, r.transfer as OutTransfer);
    expect(canGoStandard(moved)).toBe(false);
    expect(canGoFast(moved)).toBe(true);
    expect(moved.facts.releaseDelaySeconds).toBeLessThanOrEqual(6 * 3_600);
    await expect(goStandard(vault, moved)).rejects.toThrow(/can't switch/);
    r = await tick(t.id);
    expect(r.transfer.step).toBe("quoting");
    expect(r.transfer.facts.laterDepositsAtSpend).toBe(1);
  });

  it("settles a withdrawal to another wallet whose relayer call failed after it landed", async () => {
    const { t, commitment, nowSec } = await depositedAndApproved();
    world.notes.get(commitment.toLowerCase())!.status = "ACTIVE";
    const gated = (await tick(t.id)).transfer;
    addLaterDeposits(5, nowSec - 20 * 3600);
    const elsewhere = "0x00000000000000000000000000000000000FE11a" as Address;
    world.relayError = new Error("socket hang up");
    await expect(withdrawOutTo(ctx(), gated, elsewhere)).rejects.toThrow(/socket/);
    let saved = (await loadTransfer(vault, t.id)) as OutTransfer;
    expect(saved.step).toBe("exiting");

    // The runner finds the note spent and records the withdrawal, without paying again.
    const r = await tick(t.id);
    expect(r.transfer.step).toBe("withdrawn");
    expect(pool.relayWithdraw).toHaveBeenCalledTimes(1);
    saved = (await loadTransfer(vault, t.id)) as OutTransfer;
    expect(saved.facts.exitRecipient).toBe(elsewhere);
  });

  it("goes back to waiting when a withdrawal to another wallet never reached the relayer", async () => {
    const { t, commitment, nowSec } = await depositedAndApproved();
    const note = world.notes.get(commitment.toLowerCase())!;
    note.status = "ACTIVE";
    const gated = (await tick(t.id)).transfer;
    addLaterDeposits(5, nowSec - 20 * 3600);
    pool.relayWithdraw.mockImplementationOnce(() => Promise.reject(new NotSent("quote expired")));
    const elsewhere = "0x00000000000000000000000000000000000FE11a" as Address;
    await expect(withdrawOutTo(ctx(), gated, elsewhere)).rejects.toThrow(/quote expired/);
    const saved = (await loadTransfer(vault, t.id)) as OutTransfer;
    expect(saved.step).toBe("gated");
    expect(saved.facts.exitStartedAt).toBeUndefined();
    expect(note.status).toBe("ACTIVE");
  });

  it("marks the transfer rejected when the ASP declined before a withdrawal to another wallet", async () => {
    const { t, commitment } = await depositedAndApproved();
    world.notes.get(commitment.toLowerCase())!.status = "REJECTED";
    const elsewhere = "0x00000000000000000000000000000000000FE11a" as Address;
    await expect(
      withdrawOutTo(ctx(), (await loadTransfer(vault, t.id)) as OutTransfer, elsewhere),
    ).rejects.toThrow(/declined/);
    const saved = (await loadTransfer(vault, t.id)) as OutTransfer;
    expect(saved.step).toBe("rejected");
    expect(pool.relayWithdraw).not.toHaveBeenCalled();
  });

  it("resumes a transfer that failed while only waiting for the ASP", async () => {
    const { t } = await depositedAndApproved();
    const failed = applyEvent(t, "fail", Date.now(), { error: "Event log fetch failed" });
    await saveTransfer(vault, failed);
    const r = await tick(t.id);
    expect(r.transfer.step).toBe("awaiting_asp");
    expect(r.transfer.resumeStep).toBeUndefined();
  });

  it("does not resume a failure in a step that sends", async () => {
    const { t } = await depositedAndApproved();
    const failed = { ...applyEvent(t, "fail", Date.now()), resumeStep: "swapping" as const };
    await saveTransfer(vault, failed);
    const r = await tick(t.id);
    expect(r.transfer.step).toBe("failed");
  });

  it("stops at rejected when the ASP declines the deposit", async () => {
    const { t, commitment } = await depositedAndApproved();
    world.notes.get(commitment.toLowerCase())!.status = "REJECTED";
    const r = await tick(t.id);
    expect(r.transfer.step).toBe("rejected");
    expect(world.quotes).toHaveLength(0);
  });

  it("refuses an odd amount, which would pair the deposit with its withdrawal", async () => {
    const send = vi.fn(() => Promise.resolve(hex(1)));
    await expect(
      startBridgeOut(
        ctx(),
        { amountWei: NOTE + 1_234n, zcashRecipient: ua.full, estimate: EST },
        send,
      ),
    ).rejects.toThrow(/round amount/);
    expect(send).not.toHaveBeenCalled();
  });

  it("sets the transfer aside when the user declines, keeping the secret in case it was sent", async () => {
    const send = vi.fn(() =>
      Promise.reject(Object.assign(new Error("User rejected the request."), { code: 4001 })),
    );
    await expect(
      startBridgeOut(ctx(), { amountWei: NOTE, zcashRecipient: ua.full, estimate: EST }, send),
    ).rejects.toThrow(/declined/);
    expect(await vault.list("transfer/")).toEqual([]);
    // A wallet can report a rejection after it broadcast: the deposit secret stays, archived,
    // so the draft comes back (and can be ragequit) if the deposit lands.
    expect(await vault.list("discarded/")).toHaveLength(1);
    expect(await vault.list("deposit/")).toHaveLength(1);
  });

  it("adopts a deposit the wallet sent although the page never heard back", async () => {
    // The wallet broadcasts, then its answer is lost (an RPC error, a closed popup).
    const send = vi.fn(() => Promise.reject(new Error("HTTP request failed.")));
    await expect(
      startBridgeOut(ctx(), { amountWei: NOTE, zcashRecipient: ua.full, estimate: EST }, send),
    ).rejects.toThrow(/HTTP request failed/);
    const [id] = (await vault.list("transfer/")).map((k) => k.replace("transfer/", ""));
    const draft = (await loadTransfer(vault, id!)) as OutTransfer;
    expect(draft.step).toBe("draft");
    expect(draftMayHaveDeposited(draft)).toBe(true);

    // Not on-chain yet: the runner keeps looking instead of giving up.
    let r = await tick(draft.id);
    expect(r.transfer.step).toBe("draft");
    expect(r.waitMs).toBeGreaterThan(0);

    // It lands: the transfer adopts it, with no second deposit.
    const txHash = hex(424_242);
    world.receipts.set(txHash, "success");
    world.deposits.push({
      commitment: draft.facts.noteCommitment as Hex,
      asset: NATIVE,
      timestamp: Math.floor(Date.now() / 1000),
      txHash,
    });
    r = await tick(draft.id);
    expect(r.transfer.step).toBe("awaiting_asp");
    expect(r.transfer.facts.depositTx).toBe(txHash);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("guards a draft's re-send and discard, and brings a discarded draft back if it lands", async () => {
    const send = vi.fn(() => Promise.reject(new Error("HTTP request failed.")));
    await expect(
      startBridgeOut(ctx(), { amountWei: NOTE, zcashRecipient: ua.full, estimate: EST }, send),
    ).rejects.toThrow(/HTTP request failed/);
    const [id] = (await vault.list("transfer/")).map((k) => k.replace("transfer/", ""));
    let draft = (await loadTransfer(vault, id!)) as OutTransfer;

    // Minutes after the wallet was asked: its first send may still be on the way.
    const resend = vi.fn(() => Promise.resolve(hex(77)));
    await expect(resumeDraftDeposit(ctx(), draft, resend)).rejects.toThrow(/may still be sending/);
    await expect(discardDraftOut(ctx(), draft)).rejects.toThrow(/may still be sending/);

    // Later, but the wallet still has a transaction pending.
    draft = { ...draft, updatedAt: Date.now() - 11 * 60_000 };
    await saveTransfer(vault, draft);
    world.walletPending = true;
    await expect(resumeDraftDeposit(ctx(), draft, resend)).rejects.toThrow(/hasn't mined/);
    await expect(discardDraftOut(ctx(), draft)).rejects.toThrow(/hasn't mined/);
    expect(resend).not.toHaveBeenCalled();

    // Nothing pending: the draft is set aside, its prepared deposit kept.
    world.walletPending = false;
    await discardDraftOut(ctx(), draft);
    expect(await vault.list("transfer/")).toEqual([]);
    expect(await vault.list("deposit/")).toEqual([`deposit/${id!}`]);
    expect(await reviveDiscardedDeposits(vault)).toEqual([]);

    // The wallet's send lands after all: the draft comes back and is adopted.
    world.deposits.push({
      commitment: draft.facts.noteCommitment as Hex,
      asset: NATIVE,
      timestamp: Math.floor(Date.now() / 1000),
      txHash: hex(616_161),
    });
    const back = await reviveDiscardedDeposits(vault);
    expect(back.map((t) => t.id)).toEqual([id]);
    expect(await vault.list("discarded/")).toEqual([]);
    world.receipts.set(hex(616_161), "success");
    const r = await tick(id!);
    expect(r.transfer.step).toBe("awaiting_asp");
    expect(r.transfer.facts.depositTx).toBe(hex(616_161));
  });

  it("sends a prepared deposit again only once nothing suggests the first is on its way", async () => {
    const send = vi.fn(() => Promise.reject(new Error("HTTP request failed.")));
    await expect(
      startBridgeOut(ctx(), { amountWei: NOTE, zcashRecipient: ua.full, estimate: EST }, send),
    ).rejects.toThrow();
    const [id] = (await vault.list("transfer/")).map((k) => k.replace("transfer/", ""));
    const draft = {
      ...((await loadTransfer(vault, id!)) as OutTransfer),
      updatedAt: Date.now() - 11 * 60_000,
    };
    await saveTransfer(vault, draft);
    const resend = vi.fn((tx: { value: Hex }) => {
      expect(BigInt(tx.value)).toBe(NOTE);
      const h = hex(88_888);
      world.receipts.set(h, "success");
      world.deposits.push({
        commitment: draft.facts.noteCommitment as Hex,
        asset: NATIVE,
        timestamp: Math.floor(Date.now() / 1000),
        txHash: h,
      });
      return Promise.resolve(h);
    });
    const t = await resumeDraftDeposit(ctx(), draft, resend);
    expect(resend).toHaveBeenCalledTimes(1);
    expect(t.step).toBe("awaiting_asp");
  });

  it("moves on from a deposit the ASP lists while the RPC can't read its receipt", async () => {
    world.rpcDown = true;
    const send = vi.fn(() => Promise.resolve(hex(515_151)));
    const t = await startBridgeOut(
      ctx(),
      { amountWei: NOTE, zcashRecipient: ua.full, estimate: EST },
      send,
    );
    expect(t.step).toBe("depositing");

    // Not in the snapshot yet: it waits, and says the RPC is the problem.
    let r = await tick(t.id);
    expect(r.transfer.step).toBe("depositing");
    expect(r.detail).toMatch(/Can't reach BNB Chain/);

    // The ASP lists it: it is mined, so the transfer moves on without a receipt.
    world.deposits.push({
      commitment: t.facts.noteCommitment as Hex,
      asset: NATIVE,
      timestamp: Math.floor(Date.now() / 1000),
      txHash: hex(515_151),
    });
    r = await tick(t.id);
    expect(r.transfer.step).toBe("awaiting_asp");
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("doesn't withdraw at a rate below the floor until the user accepts it", async () => {
    // The user saw 1,000,000 zats for this amount; 1Click now offers 650,000.
    const { t, commitment, nowSec } = await depositedAndApproved(false, {
      zecOut: 1_000_000n,
      swapIn: SWAP_IN,
    });
    world.notes.get(commitment.toLowerCase())!.status = "ACTIVE";
    addLaterDeposits(5, nowSec - 20 * 3600);
    let r = await tick(t.id);
    r = await tick(t.id);
    expect(r.transfer.step).toBe("quoting");

    r = await tick(t.id);
    expect(r.transfer.step).toBe("quoting");
    expect(r.detail).toMatch(/below your floor/);
    expect(r.waitMs).toBeGreaterThan(0);
    expect(world.relayed).toEqual([]);
    expect(r.transfer.facts.lowQuoteOut).toBe("650000");

    // Still low on the next check: still nothing withdrawn.
    r = await tick(t.id);
    expect(world.relayed).toEqual([]);

    // The user accepts the rate on offer: the next quote goes ahead.
    await acceptLowQuote(vault, (await loadTransfer(vault, t.id)) as OutTransfer);
    r = await tick(t.id);
    expect(r.transfer.step).toBe("swapping");
    expect(world.relayed).toHaveLength(1);
    expect(r.transfer.facts.lowQuoteOut).toBeUndefined();
  });

  it("refuses to start without an estimate to set the rate floor", async () => {
    const send = vi.fn();
    await expect(
      startBridgeOut(ctx(), { amountWei: NOTE, zcashRecipient: ua.full }, send),
    ).rejects.toThrow(/estimate/);
    expect(send).not.toHaveBeenCalled();
    expect(await vault.list("transfer/")).toEqual([]);
  });

  it("refuses a transparent Zcash address before anything is signed", async () => {
    const send = vi.fn();
    await expect(
      startBridgeOut(
        ctx(),
        {
          amountWei: NOTE,
          zcashRecipient: "t1Rv4exT7bqhZqi2j7xz8bUHDMxwosrjADU",
          estimate: EST,
        },
        send,
      ),
    ).rejects.toThrow();
    expect(send).not.toHaveBeenCalled();
    expect(await vault.list("transfer/")).toEqual([]);
  });
  it("bridges USDT: approves, deposits as ppUSDT, unwraps to a topped-up one-time address and forwards the USDT", async () => {
    world.usdt.set(OWNER.toLowerCase(), 100n * 10n ** 18n);
    const sent: { to: string }[] = [];
    const send = vi.fn((tx: { to: string; value: Hex }) => {
      sent.push(tx);
      expect(BigInt(tx.value)).toBe(0n);
      const h = hex(1000 + sent.length + seq);
      world.receipts.set(h, "success");
      return Promise.resolve(h);
    });
    const t = await startBridgeOut(
      ctx(),
      {
        amountWei: USDT_IN,
        zcashRecipient: ua.full,
        payToken: "USDT",
        estimate: { zecOut: 290_000n, swapIn: USDT_IN },
      },
      send,
    );
    // The approval goes first, then the router deposit.
    expect(sent.map((x) => x.to)).toEqual([USDT, "0x9929Ad2Edc2E0B5D59C3f5b2910812D0c8b84E16"]);
    expect(t.step).toBe("awaiting_asp");
    expect(t.facts.payToken).toBe("USDT");
    expect(t.facts.usdtIn).toBe(USDT_IN.toString());
    expect(t.facts.noteValue).toBe(SHARES.toString());

    const commitment = t.facts.noteCommitment as Hex;
    world.deposits.push({
      commitment,
      asset: PPUSDT,
      timestamp: Math.floor(Date.now() / 1000) - 40 * 3600,
      txHash: t.facts.depositTx as Hex,
    });
    world.notes.get(commitment.toLowerCase())!.status = "ACTIVE";
    let r = await tick(t.id);
    expect(r.transfer.step).toBe("gated");
    // The gate counts later ppUSDT deposits, not BNB ones.
    for (let i = 0; i < 5; i++) {
      world.deposits.push({
        commitment: hex(300_000 + i),
        asset: PPUSDT,
        timestamp: Math.floor(Date.now() / 1000) - 24 * 3600 + i,
        txHash: hex(400_000 + i),
      });
    }
    r = await tick(t.id);
    expect(r.transfer.step).toBe("quoting");

    r = await tick(t.id);
    expect(r.transfer.step).toBe("swapping");
    const key = (await loadOneTimeKey(vault, t.id))!;
    expect(world.usdtRelayed).toEqual([{ recipient: key.address, extraGas: true }]);
    expect(world.relayed).toEqual([]);
    // 1Click is quoted for USDT, for the least the unwrap pays.
    const q = world.quotes.at(-1)!;
    expect(q.originAsset).toBe(ONE_CLICK_ASSETS.usdtBsc);
    expect(q.amount).toBe(USDT_OUT_MIN.toString());
    expect(r.transfer.facts.amountIn).toBe(USDT_OUT_MIN.toString());

    // The forward is a USDT transfer of exactly the quoted amount, paid with the top-up.
    r = await tick(t.id);
    const deposit = r.transfer.facts.oneClickDepositAddress!.toLowerCase();
    expect(world.usdt.get(deposit)).toBe(USDT_OUT_MIN);
    expect(world.usdt.get(key.address.toLowerCase())).toBe(10n ** 16n);
    expect(world.balances.get(key.address.toLowerCase())).toBeGreaterThan(0n);

    world.receipts.set(r.transfer.facts.forwardTx as Hex, "success");
    world.oneClick.set(deposit, { status: "SUCCESS", payoutTxHash: "zec-tx" });
    r = await tick(t.id);
    expect(r.transfer.step).toBe("delivered");
  });

  it("waits for the withdrawal's gas top-up before forwarding USDT", async () => {
    world.usdt.set(OWNER.toLowerCase(), 100n * 10n ** 18n);
    const send = vi.fn(() => {
      const h = hex(1000 + ++seq);
      world.receipts.set(h, "success");
      return Promise.resolve(h);
    });
    const t = await startBridgeOut(
      ctx(),
      {
        amountWei: USDT_IN,
        zcashRecipient: ua.full,
        payToken: "USDT",
        fast: true,
        estimate: { zecOut: 290_000n, swapIn: USDT_IN },
      },
      send,
    );
    world.notes.get((t.facts.noteCommitment as Hex).toLowerCase())!.status = "ACTIVE";
    world.deposits.push({
      commitment: t.facts.noteCommitment as Hex,
      asset: PPUSDT,
      timestamp: Math.floor(Date.now() / 1000),
      txHash: t.facts.depositTx as Hex,
    });
    await tick(t.id);
    await tick(t.id);
    let r = await tick(t.id);
    expect(r.transfer.step).toBe("swapping");
    const key = (await loadOneTimeKey(vault, t.id))!;
    // No BNB on the address (the top-up never came): nothing is signed.
    world.balances.set(key.address.toLowerCase(), 0n);
    r = await tick(t.id);
    expect(r.detail).toMatch(/lacks BNB for gas/);
    expect(r.transfer.facts.forwardTx).toBeUndefined();
  });

  it("refuses a USDT bridge out larger than the wallet's USDT before anything is signed", async () => {
    world.usdt.set(OWNER.toLowerCase(), 5n * 10n ** 18n);
    const send = vi.fn();
    await expect(
      startBridgeOut(
        ctx(),
        {
          amountWei: USDT_IN,
          zcashRecipient: ua.full,
          payToken: "USDT",
          estimate: { zecOut: 290_000n, swapIn: USDT_IN },
        },
        send,
      ),
    ).rejects.toThrow(/less USDT/);
    expect(send).not.toHaveBeenCalled();
  });

  it("withdraws a USDT bridge out to another wallet as USDT, without a gas top-up", async () => {
    world.usdt.set(OWNER.toLowerCase(), 100n * 10n ** 18n);
    const send = vi.fn(() => {
      const h = hex(1000 + ++seq);
      world.receipts.set(h, "success");
      return Promise.resolve(h);
    });
    const t = await startBridgeOut(
      ctx(),
      {
        amountWei: USDT_IN,
        zcashRecipient: ua.full,
        payToken: "USDT",
        estimate: { zecOut: 290_000n, swapIn: USDT_IN },
      },
      send,
    );
    world.notes.get((t.facts.noteCommitment as Hex).toLowerCase())!.status = "ACTIVE";
    world.deposits.push({
      commitment: t.facts.noteCommitment as Hex,
      asset: PPUSDT,
      timestamp: Math.floor(Date.now() / 1000) - 40 * 3600,
      txHash: t.facts.depositTx as Hex,
    });
    await tick(t.id);
    const elsewhere = "0x00000000000000000000000000000000000000e1" as Address;
    const done = await withdrawOutTo(
      ctx(),
      (await loadTransfer(vault, t.id)) as OutTransfer,
      elsewhere,
      { force: true },
    );
    expect(done.step).toBe("withdrawn");
    expect(done.facts.exitToken).toBe("USDT");
    expect(done.facts.exitMinOut).toBe(USDT_OUT_MIN.toString());
    expect(world.usdtRelayed).toEqual([{ recipient: elsewhere, extraGas: false }]);
    expect(world.usdt.get(elsewhere.toLowerCase())).toBeGreaterThan(0n);
  });
});

describe("a bridge out that waits before the withdrawal can always stop", () => {
  /** A deposit through the gate, waiting at `quoting` for a rate above the user's floor. */
  async function waitingForRate() {
    const { t, commitment, nowSec } = await depositedAndApproved(false, {
      zecOut: 1_000_000n,
      swapIn: SWAP_IN,
    });
    world.notes.get(commitment.toLowerCase())!.status = "ACTIVE";
    addLaterDeposits(5, nowSec - 20 * 3600);
    await tick(t.id);
    await tick(t.id);
    const r = await tick(t.id);
    expect(r.transfer.step).toBe("quoting");
    expect(r.transfer.facts.lowQuoteOut).toBeDefined();
    return { t: r.transfer, commitment };
  }

  it("stops waiting for a rate: the note waits at the gate until the user picks", async () => {
    const { t } = await waitingForRate();
    expect(canStopQuote(t)).toBe(true);
    const stopped = await stopQuoteOut(vault, t);
    expect(stopped.step).toBe("gated");
    expect(stopped.facts.quoteStopped).toBe(true);
    expect(stopped.facts.lowQuoteOut).toBeUndefined();
    // The runner leaves it at the gate: nothing quoted, nothing withdrawn.
    const quotes = world.quotes.length;
    const r = await tick(t.id);
    expect(r.transfer.step).toBe("gated");
    expect(r.detail).toMatch(/Stopped before the swap/);
    expect(world.quotes).toHaveLength(quotes);
    expect(world.relayed).toEqual([]);
    // Quote again: back to waiting for the rate.
    await resumeQuoteOut(vault, r.transfer as OutTransfer);
    expect((await tick(t.id)).transfer.step).toBe("quoting");
  });

  it("takes the deposit back publicly from a wait for the rate", async () => {
    const { t } = await waitingForRate();
    const back = await ragequitOut(ctx(), t);
    expect(back.step).toBe("exited");
    expect(pool.rageQuit).toHaveBeenCalledTimes(1);
    expect(world.relayed).toEqual([]);
  });

  it("withdraws to the user's own wallet from a wait for the rate", async () => {
    const { t } = await waitingForRate();
    const done = await withdrawOutTo(ctx(), t, OWNER, { force: true });
    expect(done.step).toBe("withdrawn");
    expect(world.relayed).toEqual([OWNER]);
  });

  it("takes a deposit back from a failure at the quote", async () => {
    const { t } = await waitingForRate();
    const failed = applyEvent(t, "fail", Date.now(), { error: "1Click is down" });
    await saveTransfer(vault, failed);
    expect(stopStep(failed)).toBe("quoting");
    expect(canStopQuote(failed)).toBe(true);
    const back = await ragequitOut(ctx(), failed);
    expect(back.step).toBe("exited");
  });

  it("goes back to the gate when the ASP shows the note can't be spent at the quote", async () => {
    const { t, commitment } = await waitingForRate();
    world.notes.get(commitment.toLowerCase())!.status = "REJECTED";
    let r = await tick(t.id);
    expect(r.transfer.step).toBe("gated");
    r = await tick(t.id);
    expect(r.transfer.step).toBe("rejected");
    const back = await ragequitOut(ctx(), r.transfer as OutTransfer);
    expect(back.step).toBe("exited");
  });

  it("finishes a deposit that was already taken back when the gate checks it", async () => {
    const { t, commitment } = await waitingForRate();
    world.notes.get(commitment.toLowerCase())!.status = "EXITED";
    let r = await tick(t.id);
    if (r.transfer.step === "gated") r = await tick(t.id);
    expect(r.transfer.step).toBe("exited");
  });

  it("stops a forward at a low rate, leaving the BNB to recover", async () => {
    const { t, commitment, nowSec } = await depositedAndApproved();
    world.notes.get(commitment.toLowerCase())!.status = "ACTIVE";
    addLaterDeposits(5, nowSec - 20 * 3600);
    await tick(t.id);
    await tick(t.id);
    let r = await tick(t.id);
    expect(r.transfer.step).toBe("swapping");
    await saveTransfer(vault, {
      ...r.transfer,
      facts: {
        ...r.transfer.facts,
        oneClickDeadline: new Date(Date.now() + 60_000).toISOString(),
        minZecPerBnb: (10n ** 30n).toString(),
      },
    });
    r = await tick(t.id);
    expect(r.transfer.facts.lowQuoteOut).toBeDefined();
    expect(canStopForward(r.transfer)).toBe(true);
    const stopped = await stopForwardOut(vault, r.transfer as OutTransfer);
    expect(stopped.step).toBe("failed");
    expect(needsSweep(stopped)).toBe(true);
    expect(world.forwarded.size).toBe(0);
    // Once a forward is signed, it can't be stopped.
    expect(
      canStopForward({ ...r.transfer, facts: { ...r.transfer.facts, forwardTx: "0x1" } }),
    ).toBe(false);
  });

  it("forwards what the one-time address holds when a different withdrawal landed", async () => {
    const { t, commitment, nowSec } = await depositedAndApproved();
    world.notes.get(commitment.toLowerCase())!.status = "ACTIVE";
    addLaterDeposits(5, nowSec - 20 * 3600);
    await tick(t.id);
    await tick(t.id);
    let r = await tick(t.id);
    expect(r.transfer.step).toBe("swapping");
    // An earlier withdrawal for less landed, not the one the quote was for.
    const addr = r.transfer.facts.oneTimeBscAddress!.toLowerCase();
    const landed = BigInt(r.transfer.facts.withdrawAmount!) - 10n ** 15n;
    world.balances.set(addr, landed);
    r = await tick(t.id);
    expect(r.transfer.facts.forwardTx).toBeUndefined();
    expect(r.transfer.facts.amountIn).toBe((landed - GAS_RESERVE).toString());
    expect(world.quotes.at(-1)?.amount).toBe((landed - GAS_RESERVE).toString());
    r = await tick(t.id);
    expect(r.transfer.facts.forwardTx).toBeDefined();
    expect(world.forwarded.get(r.transfer.facts.oneClickDepositAddress!.toLowerCase())).toBe(
      landed - GAS_RESERVE,
    );
  });
});

describe("a split that stops", () => {
  async function splitting() {
    const send = vi.fn(() => {
      const h = hex(3000 + seq);
      world.receipts.set(h, "success");
      return Promise.resolve(h);
    });
    const t = await startBridgeOut(
      ctx(),
      {
        amountWei: NOTE,
        zcashRecipient: "",
        estimate: EST,
        split: { parts: 2, recipients: [ua.full] },
      },
      send,
    );
    const commitment = t.facts.noteCommitment as Hex;
    world.notes.get(commitment.toLowerCase())!.label = "7";
    world.notes.get(commitment.toLowerCase())!.status = "ACTIVE";
    const nowSec = Math.floor(Date.now() / 1000);
    world.deposits.push({
      commitment,
      asset: NATIVE,
      timestamp: nowSec - 40 * 3600,
      txHash: t.facts.depositTx as Hex,
    });
    addLaterDeposits(5, nowSec - 30 * 3600);
    await saveTransfer(vault, {
      ...(await loadTransfer(vault, t.id))!,
      facts: { ...t.facts, releaseDelaySeconds: 60 },
    } as OutTransfer);
    await tick(t.id);
    await tick(t.id);
    const r = await tick(t.id); // part 1 made
    expect(r.transfer.step).toBe("splitting");
    return { t: r.transfer as OutTransfer, commitment };
  }

  it("takes back a part waiting to leave, then the whole deposit", async () => {
    const { t } = await splitting();
    const part = `${t.id}-part1`;
    expect(hasWaitingPart(t, await loadTransfers(vault))).toBe(true);
    const back = await ragequitOut(ctx(), t);
    expect(back.step).toBe("exited");
    expect(await loadTransfer(vault, part)).toBeUndefined();
    expect(back.facts.splitChildren ?? []).not.toContain(part);
    expect(world.relayed).toEqual([]);
  });

  it("withdraws nothing for a part its split took back while the runner held it", async () => {
    const { t } = await splitting();
    const part = (await loadTransfer(vault, `${t.id}-part1`)) as OutTransfer;
    await ragequitOut(ctx(), t);
    // The runner had read the part before it was taken back.
    const r = await advanceBridgeOut(ctx(), part);
    expect(world.relayed).toEqual([]);
    expect(r.transfer.step).toBe(part.step);
    expect(await loadTransfer(vault, part.id)).toBeUndefined();
  });

  it("takes back a part waiting to leave, to withdraw the deposit to a wallet", async () => {
    const { t } = await splitting();
    const done = await withdrawOutTo(ctx(), t, OWNER, { force: true });
    expect(done.step).toBe("withdrawn");
    expect(world.relayed).toEqual([OWNER]);
  });

  it("ends a split whose rest is too little for a part, instead of retrying for good", async () => {
    const { t, commitment } = await splitting();
    // Part 1 left; what is left in the pool is a few gwei of change.
    await tick(`${t.id}-part1`);
    for (const n of world.notes.values()) if (n.label === "7") n.status = "SPENT";
    const dust = hex(777_777);
    world.notes.set(dust.toLowerCase(), {
      commitment: dust,
      value: numberToHex(5_000_000_000n),
      status: "ACTIVE",
      label: "7",
    });
    expect(world.notes.get(commitment.toLowerCase())!.status).toBe("SPENT");
    // Part 2's time has come.
    const parent = (await loadTransfer(vault, t.id)) as OutTransfer;
    const plan = (parent.facts.splitPlan ?? []).map((p) => ({ ...p, at: Date.now() - 1 }));
    await saveTransfer(vault, { ...parent, facts: { ...parent.facts, splitPlan: plan } });
    let r = await tick(t.id);
    for (let i = 0; i < 3 && r.transfer.step === "splitting"; i++) r = await tick(t.id);
    expect(r.transfer.step).toBe("split");
    expect(r.transfer.history.at(-1)?.note).toMatch(/too little to withdraw/);
  });

  it("finishes a split whose withdrawal to a wallet, given up on, landed after all", async () => {
    const { t } = await splitting();
    await tick(`${t.id}-part1`);
    // The rest went to the wallet although the relayer never said so; a few gwei are left.
    const rest = [...world.notes.values()].find((n) => n.label === "7" && n.status === "ACTIVE")!;
    rest.status = "SPENT";
    const dust = hex(777_778);
    world.notes.set(dust.toLowerCase(), {
      commitment: dust,
      value: numberToHex(5_000_000_000n),
      status: "ACTIVE",
      label: "7",
    });
    const parent = (await loadTransfer(vault, t.id)) as OutTransfer;
    const plan = (parent.facts.splitPlan ?? []).map((p) => ({ ...p, at: Date.now() - 1 }));
    await saveTransfer(vault, {
      ...parent,
      facts: { ...parent.facts, splitPlan: plan, exitRecipient: OWNER, splitNote: rest.commitment },
    });
    const r = await tick(t.id);
    expect(r.transfer.step).toBe("withdrawn");
    expect(await loadTransfer(vault, `${t.id}-part2`)).toBeUndefined();
  });
});

describe("a stop the user chose holds when its withdrawal doesn't go out", () => {
  const elsewhere = "0x00000000000000000000000000000000000FE11a" as Address;

  async function gatedAndOpen() {
    const { t, commitment, nowSec } = await depositedAndApproved();
    const note = world.notes.get(commitment.toLowerCase())!;
    note.status = "ACTIVE";
    const gated = (await tick(t.id)).transfer as OutTransfer;
    expect(gated.step).toBe("gated");
    addLaterDeposits(5, nowSec - 20 * 3600);
    return { t: gated, note };
  }

  it("waits stopped, swapping nothing, when the withdrawal never reached the relayer", async () => {
    const { t } = await gatedAndOpen();
    pool.relayWithdraw.mockImplementationOnce(() => Promise.reject(new NotSent("quote expired")));
    await expect(withdrawOutTo(ctx(), t, elsewhere)).rejects.toThrow(/quote expired/);
    let r = await tick(t.id);
    expect(r.transfer.step).toBe("gated");
    expect(r.transfer.facts.quoteStopped).toBe(true);
    expect(r.detail).toMatch(/Stopped before the swap/);
    r = await tick(t.id);
    expect(world.quotes).toHaveLength(0);
    expect(world.relayed).toHaveLength(0);
    // Only the user's say-so sends it to Zcash after all.
    await resumeQuoteOut(vault, r.transfer as OutTransfer);
    r = await tick(t.id);
    expect(r.transfer.step).toBe("quoting");
  });

  it("waits stopped after giving up on a withdrawal, and records it when it lands late", async () => {
    const { t, note } = await gatedAndOpen();
    // The relayer took it but nothing has landed yet, and the answer is lost.
    pool.relayWithdraw.mockImplementationOnce(() => Promise.reject(new Error("socket hang up")));
    await expect(withdrawOutTo(ctx(), t, elsewhere)).rejects.toThrow(/socket/);
    let r = await tick(t.id);
    expect(r.transfer.step).toBe("exiting");
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.now() + EXIT_GRACE_MS + 60_000);
    r = await tick(t.id);
    expect(r.transfer.step).toBe("gated");
    expect(r.transfer.facts.quoteStopped).toBe(true);
    // The in-flight mark stays, so a late landing is still found.
    expect(r.transfer.facts.exitStartedAt).toBeTypeOf("number");
    r = await tick(t.id);
    expect(r.detail).toMatch(/Stopped before the swap/);
    expect(world.quotes).toHaveLength(0);
    // It lands after all: recorded as withdrawn to the wallet, not failed.
    note.status = "SPENT";
    r = await tick(t.id);
    expect(r.transfer.step).toBe("withdrawn");
    expect(r.transfer.error).toBeUndefined();
    expect(r.transfer.history.at(-1)?.note).toMatch(/landed after all/);
  });

  it("finds a late withdrawal to a wallet while quoting, instead of failing", async () => {
    const { t, note } = await gatedAndOpen();
    pool.relayWithdraw.mockImplementationOnce(() => Promise.reject(new Error("socket hang up")));
    await expect(withdrawOutTo(ctx(), t, elsewhere)).rejects.toThrow(/socket/);
    await tick(t.id);
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.now() + EXIT_GRACE_MS + 60_000);
    let r = await tick(t.id);
    expect(r.transfer.step).toBe("gated");
    // The user asks for the swap again; then the withdrawal lands.
    await resumeQuoteOut(vault, r.transfer as OutTransfer);
    r = await tick(t.id);
    expect(r.transfer.step).toBe("quoting");
    note.status = "SPENT";
    r = await tick(t.id);
    expect(r.transfer.step).toBe("withdrawn");
    expect(world.relayed).toHaveLength(0);
  });

  it("holds a take-back whose answer was lost until the note shows exited", async () => {
    const { t, commitment } = await depositedAndApproved();
    pool.rageQuit.mockImplementationOnce(() => Promise.reject(new Error("timeout")));
    await expect(ragequitOut(ctx(), t)).rejects.toThrow(/timeout/);
    const saved = (await loadTransfer(vault, t.id)) as OutTransfer;
    expect(saved.facts.ragequitStartedAt).toBeTypeOf("number");
    // A second tap sends nothing while the first may still land.
    await expect(ragequitOut(ctx(), saved)).rejects.toThrow(/already on its way/);
    expect(pool.rageQuit).toHaveBeenCalledTimes(1);
    // The ASP approves meanwhile: the runner does not move on past the take-back.
    world.notes.get(commitment.toLowerCase())!.status = "ACTIVE";
    let r = await tick(t.id);
    expect(r.transfer.step).toBe("awaiting_asp");
    expect(r.detail).toMatch(/take-back/);
    world.notes.get(commitment.toLowerCase())!.status = "EXITED";
    r = await tick(t.id);
    expect(r.transfer.step).toBe("exited");
    expect(r.transfer.facts.ragequitStartedAt).toBeUndefined();
  });

  it("lets a take-back go that never landed, and one the wallet declined at once", async () => {
    const { t } = await depositedAndApproved();
    pool.rageQuit.mockImplementationOnce(() =>
      Promise.reject(Object.assign(new Error("User rejected the request."), { code: 4001 })),
    );
    await expect(ragequitOut(ctx(), t)).rejects.toThrow(/rejected/);
    let saved = (await loadTransfer(vault, t.id)) as OutTransfer;
    expect(saved.facts.ragequitStartedAt).toBeUndefined();

    pool.rageQuit.mockImplementationOnce(() => Promise.reject(new Error("timeout")));
    await expect(ragequitOut(ctx(), saved)).rejects.toThrow(/timeout/);
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.now() + 31 * 60_000);
    const r = await tick(t.id);
    expect(r.transfer.step).toBe("awaiting_asp");
    expect(r.transfer.facts.ragequitStartedAt).toBeUndefined();
    expect(r.transfer.history.at(-1)?.note).toMatch(/never landed/);
    saved = (await loadTransfer(vault, t.id)) as OutTransfer;
    const back = await ragequitOut(ctx(), saved);
    expect(back.step).toBe("exited");
  });

  it("records a note taken back elsewhere while it waited for the ASP", async () => {
    const { t, commitment } = await depositedAndApproved();
    world.notes.get(commitment.toLowerCase())!.status = "EXITED";
    const r = await tick(t.id);
    expect(r.transfer.step).toBe("exited");
  });

  it("acts on the vault's copy when a low quote is accepted", async () => {
    const { t } = await depositedAndApproved();
    // The page shows an old copy; the runner has since moved the transfer on.
    const stale = { ...t, step: "quoting" as const, facts: { ...t.facts, lowQuoteOut: "1" } };
    await expect(acceptLowQuote(vault, stale)).rejects.toThrow(/no quote waiting/i);
  });
});

describe("a split's leftovers and parts", () => {
  async function splitting() {
    const send = vi.fn(() => {
      const h = hex(4000 + seq);
      world.receipts.set(h, "success");
      return Promise.resolve(h);
    });
    const t = await startBridgeOut(
      ctx(),
      {
        amountWei: NOTE,
        zcashRecipient: "",
        estimate: EST,
        split: { parts: 2, recipients: [ua.full] },
      },
      send,
    );
    const commitment = t.facts.noteCommitment as Hex;
    world.notes.get(commitment.toLowerCase())!.label = "7";
    world.notes.get(commitment.toLowerCase())!.status = "ACTIVE";
    const nowSec = Math.floor(Date.now() / 1000);
    world.deposits.push({
      commitment,
      asset: NATIVE,
      timestamp: nowSec - 40 * 3600,
      txHash: t.facts.depositTx as Hex,
    });
    addLaterDeposits(5, nowSec - 30 * 3600);
    await saveTransfer(vault, {
      ...(await loadTransfer(vault, t.id))!,
      facts: { ...t.facts, releaseDelaySeconds: 60 },
    } as OutTransfer);
    await tick(t.id);
    await tick(t.id);
    const r = await tick(t.id);
    expect(r.transfer.step).toBe("splitting");
    return { t: r.transfer as OutTransfer, commitment };
  }

  it("keeps the dust a split leaves and takes it back on request", async () => {
    const { t } = await splitting();
    await tick(`${t.id}-part1`);
    for (const n of world.notes.values()) if (n.label === "7") n.status = "SPENT";
    const dust = hex(888_888);
    world.notes.set(dust.toLowerCase(), {
      commitment: dust,
      value: numberToHex(5_000_000_000n),
      status: "ACTIVE",
      label: "7",
    });
    const parent = (await loadTransfer(vault, t.id)) as OutTransfer;
    const plan = (parent.facts.splitPlan ?? []).map((p) => ({ ...p, at: Date.now() - 1 }));
    await saveTransfer(vault, { ...parent, facts: { ...parent.facts, splitPlan: plan } });
    let r = await tick(t.id);
    for (let i = 0; i < 3 && r.transfer.step === "splitting"; i++) r = await tick(t.id);
    expect(r.transfer.step).toBe("split");
    expect(r.transfer.facts.splitRest).toBe("5000000000");
    const done = await takeBackSplitRest(ctx(), r.transfer as OutTransfer);
    expect(pool.rageQuit).toHaveBeenCalledWith({ commitment: dust });
    expect(done.step).toBe("split");
    expect(done.facts.splitRestTx).toBe(hex(990_099));
    // Once is enough.
    await takeBackSplitRest(ctx(), done);
    expect(pool.rageQuit).toHaveBeenCalledTimes(1);
  });

  it("stops a split whose withdrawal to a wallet didn't go out, and goes on when asked", async () => {
    const { t } = await splitting();
    pool.relayWithdraw.mockImplementationOnce(() => Promise.reject(new NotSent("quote expired")));
    await expect(withdrawOutTo(ctx(), t, OWNER, { force: true })).rejects.toThrow(/expired/);
    let parent = (await loadTransfer(vault, t.id)) as OutTransfer;
    expect(parent.step).toBe("gated");
    expect(parent.facts.quoteStopped).toBe(true);
    // Back to the split, which starts no new part while stopped.
    await tick(t.id);
    parent = (await loadTransfer(vault, t.id)) as OutTransfer;
    expect(parent.step).toBe("splitting");
    const plan = (parent.facts.splitPlan ?? []).map((p) => ({ ...p, at: Date.now() - 1 }));
    await saveTransfer(vault, { ...parent, facts: { ...parent.facts, splitPlan: plan } });
    let r = await tick(t.id);
    expect(r.detail).toMatch(/Stopped/);
    expect(r.transfer.facts.splitChildren ?? []).toHaveLength(0);
    await resumeQuoteOut(vault, r.transfer as OutTransfer);
    r = await tick(t.id);
    expect(r.transfer.facts.splitChildren?.length).toBe(1);
  });

  it("refuses to set a part aside while another tab runs it", async () => {
    const { t } = await splitting();
    const part = `${t.id}-part1`;
    // Another tab holds the part's lock.
    const held = new Set([`underpass:transfer:${part}`]);
    const locks = {
      request: (
        name: string,
        a: unknown,
        b?: (l: unknown) => Promise<unknown>,
      ): Promise<unknown> => {
        const fn = (b ?? a) as (l: unknown) => Promise<unknown>;
        const opts = (b ? a : {}) as { ifAvailable?: boolean };
        if (held.has(name) && opts.ifAvailable) return fn(null);
        return fn({ name });
      },
    };
    vi.stubGlobal("navigator", { locks });
    try {
      await expect(ragequitOut(ctx(), t)).rejects.toThrow(/busy in another tab/);
      expect(await loadTransfer(vault, part)).toBeDefined();
      expect(pool.rageQuit).not.toHaveBeenCalled();
      held.clear();
      const back = await ragequitOut(ctx(), t);
      expect(back.step).toBe("exited");
      expect(await loadTransfer(vault, part)).toBeUndefined();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("a recovery in flight", () => {
  it("refuses to forward the one-time address's BNB while a recovery of it is out", async () => {
    const { t } = await depositedAndApproved();
    const swapping = {
      ...t,
      step: "swapping" as const,
      facts: {
        ...t.facts,
        oneTimeBscAddress: "0x00000000000000000000000000000000000000b1",
        oneClickDepositAddress: "0x00000000000000000000000000000000000000d1",
        sweepTx: hex(4242),
      },
    };
    await saveTransfer(vault, swapping as OutTransfer);
    const r = await tick(t.id);
    expect(r.transfer.step).toBe("failed");
    expect(r.transfer.error).toMatch(/recovery/);
    expect(world.forwarded.size).toBe(0);
  });
});
