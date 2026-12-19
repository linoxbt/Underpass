/**
 * Bridge in, the steps the user drives: taking a quote and paying it from NoirWallet. Covers
 * the refund-address consent, keys saved only after a quote, and the guard against paying a
 * quote twice when the wallet's answer is unclear.
 */
import { type InTransfer, shieldedRefundAddress } from "@underpass/core";
import type { Address } from "viem";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ua from "../../../../../packages/core/src/fixtures/zcash-keys-ua-pair.json";

const OWNER = "0x00000000000000000000000000000000000000aa" as Address;
const T_ADDR = "t1Rv4exT7bqhZqi2j7xz8bUHDMxwosrjADU";
/** The Orchard-only form of the wallet's address: what 1Click takes as a confidential refund. */
const ORCHARD = shieldedRefundAddress(ua.full, "mainnet");

const world = {
  quotes: [] as { refundTo: string }[],
  /** 1Click refuses refunds to these addresses. */
  refusedRefunds: new Set<string>(),
  quoteFails: false,
  /** Deposit transactions reported to 1Click. */
  submitted: [] as string[],
};

vi.mock("../network", async () => {
  const { getNetworkConfig } = await import("@underpass/core");
  return { network: getNetworkConfig("mainnet") };
});
vi.mock("./common", async (orig) => {
  const actual = await orig<typeof import("./common")>();
  return { ...actual, poolGasReserve: () => Promise.resolve(1_000_000_000_000_000n) };
});
vi.mock("../oneclick", async (orig) => {
  const actual = await orig<typeof import("../oneclick")>();
  return {
    ...actual,
    submitDepositTx: (txid: string) => {
      world.submitted.push(txid);
      return Promise.resolve();
    },
    getQuote: (body: { refundTo: string; amount: string }) => {
      world.quotes.push(body);
      if (world.quoteFails)
        return Promise.reject(new actual.OneClickError("1Click is down", false, 503, undefined));
      if (world.refusedRefunds.has(body.refundTo)) {
        return Promise.reject(
          new actual.OneClickError("refundTo is not a valid address", false, 400, undefined),
        );
      }
      return Promise.resolve({
        depositAddress: "t1DepositAddressForOneClickXXXXXXXX",
        amountIn: 1_400_000n,
        amountOut: BigInt(body.amount),
        deadline: new Date(Date.now() + 3_600_000).toISOString(),
        seconds: 450,
      });
    },
  };
});

const { fundBridgeIn, startBridgeIn, TransparentRefundNeeded } = await import("./in");
const { loadTransfer, loadTransfers } = await import("../transfers");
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

const wallet = (send: () => Promise<string>, shielded: string | null = ua.full) => ({
  shieldedAddress: shielded,
  transparentAddress: T_ADDR,
  signAndSendTransaction: vi.fn(send),
});

let vault: Vault;
beforeEach(() => {
  vault = memoryVault();
  world.quotes = [];
  world.refusedRefunds = new Set();
  world.quoteFails = false;
  world.submitted = [];
});

const DEPOSIT = 20_000_000_000_000_000n;

describe("startBridgeIn", () => {
  it("refunds to the Orchard receiver and saves the key with the quote", async () => {
    const t = await startBridgeIn(
      { vault },
      { depositWei: DEPOSIT, zcash: wallet(() => Promise.resolve("")) },
    );
    expect(world.quotes.map((q) => q.refundTo)).toEqual([ORCHARD]);
    expect(t.step).toBe("funding");
    expect(await vault.list("otk/")).toEqual([`otk/${t.id}`]);
  });

  it("asks before falling back to the public transparent address", async () => {
    world.refusedRefunds.add(ORCHARD);
    const z = wallet(() => Promise.resolve(""));
    await expect(
      startBridgeIn({ vault }, { depositWei: DEPOSIT, zcash: z }),
    ).rejects.toBeInstanceOf(TransparentRefundNeeded);
    // Nothing is left behind by the refused attempt.
    expect(await loadTransfers(vault)).toEqual([]);
    expect(await vault.list("otk/")).toEqual([]);

    const t = await startBridgeIn(
      { vault },
      { depositWei: DEPOSIT, zcash: z, allowTransparentRefund: true },
    );
    expect(world.quotes.at(-1)!.refundTo).toBe(T_ADDR);
    expect(t.step).toBe("funding");
  });

  it("refuses a wallet with only a transparent address unless the user agrees", async () => {
    const z = wallet(() => Promise.resolve(""), null);
    await expect(
      startBridgeIn({ vault }, { depositWei: DEPOSIT, zcash: z }),
    ).rejects.toBeInstanceOf(TransparentRefundNeeded);
    expect(world.quotes).toEqual([]);
  });

  it("saves no one-time key when the quote fails", async () => {
    world.quoteFails = true;
    const z = wallet(() => Promise.resolve(""));
    await expect(startBridgeIn({ vault }, { depositWei: DEPOSIT, zcash: z })).rejects.toThrow(
      /down/,
    );
    expect(await vault.list("otk/")).toEqual([]);
    expect(await loadTransfers(vault)).toEqual([]);
  });
});

describe("fundBridgeIn", () => {
  const started = async () =>
    startBridgeIn({ vault }, { depositWei: DEPOSIT, zcash: wallet(() => Promise.resolve("")) });

  it("lets the user pay again at once after declining in the wallet", async () => {
    const t = await started();
    const declined = Object.assign(new Error("User rejected the request"), {
      code: "USER_REJECTED",
    });
    await expect(
      fundBridgeIn(
        { vault },
        t,
        wallet(() => Promise.reject(declined)),
      ),
    ).rejects.toThrow();
    const after = (await loadTransfer(vault, t.id)) as InTransfer;
    expect(after.facts.fundingRequestedAt).toBeUndefined();
  });

  it("keeps the payment mark when the wallet's answer is unclear", async () => {
    const t = await started();
    const unclear = new Error("Request timed out");
    await expect(
      fundBridgeIn(
        { vault },
        t,
        wallet(() => Promise.reject(unclear)),
      ),
    ).rejects.toThrow();
    const after = (await loadTransfer(vault, t.id)) as InTransfer;
    // The ZEC may have gone out: the transfer looks for it at 1Click instead of paying again.
    expect(after.facts.fundingRequestedAt).toBeDefined();
  });

  it("keeps the payment mark when the session drops during the request", async () => {
    const t = await started();
    // WalletConnect raises this after the wallet answered if the session changed mid-call.
    const dropped = Object.assign(new Error("Wallet not connected"), {
      code: "WALLET_NOT_CONNECTED",
    });
    await expect(
      fundBridgeIn(
        { vault },
        t,
        wallet(() => Promise.reject(dropped)),
      ),
    ).rejects.toThrow();
    const after = (await loadTransfer(vault, t.id)) as InTransfer;
    expect(after.facts.fundingRequestedAt).toBeDefined();
  });

  it("refuses to ask a wallet that isn't connected, and sets no payment mark", async () => {
    const t = await started();
    const send = vi.fn(() => Promise.resolve("never"));
    await expect(
      fundBridgeIn({ vault }, t, {
        shieldedAddress: null,
        transparentAddress: null,
        signAndSendTransaction: send,
      }),
    ).rejects.toThrow(/Connect NoirWallet/);
    expect(send).not.toHaveBeenCalled();
    const after = (await loadTransfer(vault, t.id)) as InTransfer;
    expect(after.facts.fundingRequestedAt).toBeUndefined();
  });

  it("pays the quoted amount from the shielded balance", async () => {
    const t = await started();
    const z = wallet(() => Promise.resolve("zec-txid"));
    const sent = await fundBridgeIn({ vault }, t, z);
    expect(z.signAndSendTransaction).toHaveBeenCalledWith({
      to: "t1DepositAddressForOneClickXXXXXXXX",
      amount: "0.014",
      fundingSource: "shielded",
    });
    expect(sent.step).toBe("swapping");
    expect(world.submitted).toEqual(["zec-txid"]);
  });
});
