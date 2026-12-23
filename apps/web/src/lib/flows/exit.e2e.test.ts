/**
 * Private exit against simulated services: the pool account, the ASP snapshot, the relayer
 * and BNB Chain. Covers the gate, refused recipients, a relay that errors without saying
 * whether it went out, a reload after a relay, and a reverted withdrawal.
 */
import {
  applyEvent,
  createTransfer,
  newTransferId,
  type InEvent,
  type InTransfer,
} from "@underpass/core";
import { getAddress, numberToHex, type Address } from "viem";
import { beforeEach, describe, expect, it, vi } from "vitest";

const OWNER = getAddress("0x00000000000000000000000000000000000000AA".toLowerCase());
const ONE_TIME = getAddress("0x00000000000000000000000000000000000000Bb".toLowerCase());
const FRESH = getAddress("0x00000000000000000000000000000000000000Cc".toLowerCase());
const CONTRACT = getAddress("0x00000000000000000000000000000000000000Dd".toLowerCase());
const COMMITMENT = numberToHex(77, { size: 32 });
const VALUE = numberToHex(20_000_000_000_000_000n);
const DAY = 86_400;

class NotSent extends Error {}

const world = {
  note: { commitment: COMMITMENT, value: VALUE, status: "ACTIVE" },
  later: 6,
  ageSeconds: 2 * DAY,
  relayed: [] as Address[],
  relayOutcome: "success" as "success" | "reverted" | "unclear" | "not-sent",
  swapped: [] as Address[],
  swapRefused: false,
};

vi.mock("../network", async () => {
  const { getNetworkConfig } = await import("@underpass/core");
  return { network: getNetworkConfig("mainnet") };
});
vi.mock("../asp", () => ({
  loadPoolActivity: () => {
    const now = Math.floor(Date.now() / 1000);
    const asset = "0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE";
    const mine = { commitment: COMMITMENT, asset, timestamp: now - world.ageSeconds, txHash: "0x" };
    const later = Array.from({ length: world.later }, (_, i) => ({
      commitment: numberToHex(1000 + i, { size: 32 }),
      asset,
      timestamp: now - world.ageSeconds + 60 * (i + 1),
      txHash: "0x",
    }));
    return Promise.resolve({ deposits: [mine, ...later] });
  },
  findDeposit: (a: { deposits: { commitment: string }[] }, c: string) =>
    a.deposits.find((d) => d.commitment.toLowerCase() === c.toLowerCase()),
}));
vi.mock("../pools", () => ({
  findNote: () => Promise.resolve({ ...world.note }),
  savePool: () => Promise.resolve(),
}));
vi.mock("../withdraw", () => ({
  prepareRelayedWithdraw: (_: unknown, _note: unknown, recipient: Address) =>
    Promise.resolve({ option: { recipient }, amount: 1n, fee: 2n, expiresAt: Date.now() + 60_000 }),
  prepareRelayedSwap: (_: unknown, _note: unknown, recipient: Address) =>
    world.swapRefused
      ? Promise.reject(new Error("The relayer swaps notes up to 0.4 BNB; exit this one as BNB."))
      : Promise.resolve({
          params: { recipientAddress: recipient },
          fee: 3n,
          minOut: 12_000_000_000_000_000_000n,
          estimatedOut: 12_100_000_000_000_000_000n,
          expiresAt: Date.now() + 60_000,
        }),
  failedBeforeRelay: (e: unknown) => e instanceof NotSent,
}));
vi.mock("./in", () => ({
  poolName: (id: string) => `pool/in/${id}`,
  openOneTimePool: () =>
    Promise.resolve({
      discoverNotes: () => Promise.resolve(),
      relayWithdrawAndSwap: ({ recipientAddress }: { recipientAddress: Address }) => {
        world.swapped.push(recipientAddress);
        world.note.status = "SPENT";
        return Promise.resolve({ status: true, txHash: "0x5a7" });
      },
      relayWithdraw: ({ recipient }: { recipient: Address }) => {
        switch (world.relayOutcome) {
          case "not-sent":
            return Promise.reject(new NotSent("fee commitment expired"));
          case "unclear":
            return Promise.reject(new Error("socket hang up"));
          case "reverted":
            return Promise.resolve({ status: false, txHash: "0xbad" });
          default:
            world.relayed.push(recipient);
            world.note.status = "SPENT";
            return Promise.resolve({ status: true, txHash: "0xe417" });
        }
      },
    }),
}));
vi.mock("./common", () => ({
  errorMessage: (e: unknown) => (e instanceof Error ? e.message : String(e)),
  publicClient: {
    getCode: ({ address }: { address: Address }) =>
      Promise.resolve(address.toLowerCase() === CONTRACT.toLowerCase() ? "0x6080" : undefined),
  },
}));

const { exitNote, exitInFlight, hasExited, trackExit } = await import("./exit");
const { loadTransfer, saveTransfer } = await import("../transfers");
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
let t: InTransfer;

beforeEach(async () => {
  world.note = { commitment: COMMITMENT, value: VALUE, status: "ACTIVE" };
  world.later = 6;
  world.ageSeconds = 2 * DAY;
  world.relayed = [];
  world.relayOutcome = "success";
  world.swapped = [];
  world.swapRefused = false;
  vault = memoryVault();
  const now = Date.now();
  let x = createTransfer("in", "mainnet", newTransferId(), now, { oneTimeBscAddress: ONE_TIME });
  // Walk the machine to a note in the pool, as bridge in leaves it.
  for (const e of <InEvent[]>[
    "quote_accepted",
    "zec_sent",
    "swap_succeeded",
    "deposit_sent",
    "deposit_confirmed",
    "asp_approved",
  ]) {
    x = applyEvent(x, e, now);
  }
  t = { ...x, facts: { ...x.facts, noteCommitment: COMMITMENT, noteValue: "20000000000000000" } };
  await saveTransfer(vault, t);
});

const reload = async () => (await loadTransfer(vault, t.id)) as InTransfer;

describe("private exit", () => {
  it("withdraws to a fresh address once the gate is open", async () => {
    const done = await exitNote(vault, t, FRESH);
    expect(world.relayed).toEqual([FRESH]);
    expect(done.facts.exitTx).toBe("0xe417");
    expect(done.facts.exitRecipient).toBe(FRESH);
    expect(done.facts.laterDepositsAtSpend).toBe(6);
    expect(done.step).toBe("withdrawn");
    expect(hasExited(done)).toBe(true);
    expect((await reload()).facts.exitTx).toBe("0xe417");
  });

  it("refuses while the gate is closed, unless forced", async () => {
    world.later = 2;
    await expect(exitNote(vault, t, FRESH)).rejects.toThrow(/anonymity wait is not over/);
    expect(world.relayed).toEqual([]);
    await exitNote(vault, t, FRESH, { force: true });
    expect(world.relayed).toEqual([FRESH]);
  });

  it("refuses the transfer's own one-time address and contracts", async () => {
    await expect(exitNote(vault, t, ONE_TIME)).rejects.toThrow(/one-time addresses/);
    await expect(exitNote(vault, t, CONTRACT)).rejects.toThrow(/contract/);
    expect(world.relayed).toEqual([]);
  });

  it("clears the mark when the relay certainly didn't go out", async () => {
    world.relayOutcome = "not-sent";
    await expect(exitNote(vault, t, FRESH)).rejects.toThrow();
    const after = await reload();
    expect(after.step).toBe("in_pool");
    expect(after.facts.exitStartedAt).toBeUndefined();
  });

  it("waits on an unclear relay instead of racing it, then finds it landed", async () => {
    world.relayOutcome = "unclear";
    await expect(exitNote(vault, t, FRESH)).rejects.toThrow(/socket/);
    const pending = await reload();
    expect(pending.step).toBe("exiting");
    expect(exitInFlight(pending)).toBe(true);
    // No second exit while the first may still land.
    await expect(exitNote(vault, pending, FRESH)).rejects.toThrow(/not ready/);
    expect((await trackExit(vault, pending)).transfer.step).toBe("exiting");
    // The relayer did send it: the note shows spent.
    world.note.status = "SPENT";
    const found = (await trackExit(vault, pending)).transfer;
    expect(found.step).toBe("withdrawn");
    expect(found.facts.exitedAt).toBeDefined();
    expect(found.facts.exitRecipient).toBe(FRESH);
  });

  it("returns an unclear relay to the pool once the grace window passes unspent", async () => {
    world.relayOutcome = "unclear";
    await expect(exitNote(vault, t, FRESH)).rejects.toThrow(/socket/);
    const pending = await reload();
    const stale = {
      ...pending,
      facts: { ...pending.facts, exitStartedAt: Date.now() - 11 * 60_000 },
    };
    const back = (await trackExit(vault, stale)).transfer;
    expect(back.step).toBe("in_pool");
    expect(back.facts.exitStartedAt).toBeUndefined();

    // The relayer lands it after all: the next exit attempt records it instead of failing.
    world.note.status = "SPENT";
    const late = await exitNote(vault, back, FRESH);
    expect(late.step).toBe("withdrawn");
    expect(world.relayed).toEqual([]);
  });

  it("lets a reverted withdrawal be tried again", async () => {
    world.relayOutcome = "reverted";
    await expect(exitNote(vault, t, FRESH)).rejects.toThrow(/reverted/);
    const after = await reload();
    expect(after.facts.exitStartedAt).toBeUndefined();
    world.relayOutcome = "success";
    await exitNote(vault, after, FRESH);
    expect(world.relayed).toEqual([FRESH]);
  });
});

describe("private exit as USDT", () => {
  it("swaps the note to USDT in the relayed exit", async () => {
    const done = await exitNote(vault, t, FRESH, { token: "USDT" });
    expect(world.swapped).toEqual([FRESH]);
    expect(world.relayed).toEqual([]);
    expect(done.step).toBe("withdrawn");
    expect(done.facts.exitToken).toBe("USDT");
    expect(done.facts.exitMinOut).toBe("12000000000000000000");
    expect(done.facts.relayerFee).toBe("3");
    expect(done.facts.exitTx).toBe("0x5a7");
  });

  it("leaves the note untouched when the swap is refused", async () => {
    world.swapRefused = true;
    await expect(exitNote(vault, t, FRESH, { token: "USDT" })).rejects.toThrow(/up to 0.4 BNB/);
    const saved = await reload();
    expect(saved.step).toBe("in_pool");
    expect(saved.facts.exitToken).toBeUndefined();
    expect(world.swapped).toEqual([]);
  });
});
