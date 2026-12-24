/**
 * Pay links, both sides. The receiver's link names only a fresh one-time address and the BNB
 * it must get, and its transfer waits for that BNB before the pool deposit. The payer's side
 * quotes exactly that, refunds to the payer's own address, refuses a link already paid, and
 * never offers to pay twice when the wallet's answer is unclear.
 */
import { decodePayLink, shieldedRefundAddress, type InTransfer } from "@underpass/core";
import type { Address } from "viem";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ua from "../../../../../packages/core/src/fixtures/zcash-keys-ua-pair.json";

const OWNER = "0x00000000000000000000000000000000000000aa" as Address;
const ORCHARD = shieldedRefundAddress(ua.full, "mainnet");
const RESERVE = 1_000_000_000_000_000n;
const DEPOSIT = 20_000_000_000_000_000n;

const world = {
  balance: 0n,
  nonce: 0,
  quotes: [] as { refundTo: string; amount: string; recipient: string }[],
  deadlineMs: 3_600_000,
  status: "PENDING_DEPOSIT",
};

vi.mock("../network", async () => {
  const { getNetworkConfig } = await import("@underpass/core");
  return { network: getNetworkConfig("mainnet") };
});
vi.mock("./common", async (orig) => {
  const actual = await orig<typeof import("./common")>();
  return {
    ...actual,
    poolGasReserve: () => Promise.resolve(RESERVE),
    publicClient: {
      getBalance: () => Promise.resolve(world.balance),
      getTransactionCount: () => Promise.resolve(world.nonce),
    },
  };
});
vi.mock("../oneclick", async (orig) => {
  const actual = await orig<typeof import("../oneclick")>();
  return {
    ...actual,
    getStatus: () => Promise.resolve({ status: world.status }),
    submitDepositTx: () => Promise.resolve(),
    getQuote: (body: { refundTo: string; amount: string; recipient: string }) => {
      world.quotes.push(body);
      return Promise.resolve({
        depositAddress: "t1DepositAddressForOneClickXXXXXXXX",
        amountIn: 1_400_000n,
        amountOut: BigInt(body.amount),
        deadline: new Date(Date.now() + world.deadlineMs).toISOString(),
        seconds: 450,
      });
    },
  };
});

const store = new Map<string, string>();
vi.stubGlobal("localStorage", {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
});

const { advanceBridgeIn, createPayLink, payLinkUrl } = await import("./in");
const { loadPayment, payWithWallet, quoteLink } = await import("./pay");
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

const payer = (send: () => Promise<string>) => ({
  shieldedAddress: ua.full,
  transparentAddress: "t1Rv4exT7bqhZqi2j7xz8bUHDMxwosrjADU",
  signAndSendTransaction: vi.fn(send),
});

let vault: Vault;
beforeEach(() => {
  vault = memoryVault();
  world.balance = 0n;
  world.nonce = 0;
  world.quotes = [];
  world.deadlineMs = 3_600_000;
  world.status = "PENDING_DEPOSIT";
  store.clear();
});

describe("the receiver's link", () => {
  it("names a fresh one-time address and the deposit plus gas, and keeps the key", async () => {
    const t = await createPayLink({ vault }, { depositWei: DEPOSIT });
    expect(t.step).toBe("requested");
    expect(await vault.list("otk/")).toEqual([`otk/${t.id}`]);
    const url = payLinkUrl(t, "https://underpass.linoxbt.tech");
    expect(url.startsWith("https://underpass.linoxbt.tech/app/pay#")).toBe(true);
    const link = decodePayLink(url.split("#")[1]!, DEPOSIT);
    expect(link.to.toLowerCase()).toBe(t.facts.oneTimeBscAddress!.toLowerCase());
    expect(link.wei).toBe(DEPOSIT + RESERVE);
    // Nothing about the receiver beyond that: no wallet, no Zcash address.
    expect(url).not.toContain(OWNER.slice(2));
  });

  it("refuses less than the pool takes", async () => {
    await expect(createPayLink({ vault }, { depositWei: DEPOSIT - 1n })).rejects.toThrow(
      /at least 0.02 BNB/,
    );
  });

  it("waits for the payer, then hands the BNB to the pool deposit", async () => {
    const t = await createPayLink({ vault }, { depositWei: DEPOSIT });
    const idle = await advanceBridgeIn({ vault }, t);
    expect(idle.transfer.step).toBe("requested");
    expect(idle.detail).toBe("Waiting for the payer");
    world.balance = RESERVE;
    const partial = await advanceBridgeIn({ vault }, t);
    expect(partial.transfer.step).toBe("requested");
    expect(partial.detail).toBe("Part of the payment arrived");
    world.balance = DEPOSIT + RESERVE;
    const paid = await advanceBridgeIn({ vault }, t);
    expect((paid.transfer as InTransfer).step).toBe("received");
  });
});

describe("the payer's side", () => {
  const link = async () => {
    const t = await createPayLink({ vault }, { depositWei: DEPOSIT });
    return decodePayLink(payLinkUrl(t, "https://x").split("#")[1]!, DEPOSIT);
  };

  it("quotes exactly the link's BNB to its address, refunds to the payer", async () => {
    const l = await link();
    const p = await quoteLink(
      l,
      payer(() => Promise.resolve("")),
    );
    expect(world.quotes).toHaveLength(1);
    expect(world.quotes[0]).toMatchObject({
      amount: l.wei.toString(),
      recipient: l.to,
      refundTo: ORCHARD,
    });
    expect(loadPayment(l.to)).toEqual(p);
  });

  it("refuses a link whose address already holds BNB or has sent a transaction", async () => {
    const l = await link();
    // A few wei sent by anyone don't make the link look paid.
    world.balance = 1n;
    await quoteLink(
      l,
      payer(() => Promise.resolve("")),
    );
    store.clear();
    world.quotes = [];
    world.balance = l.wei;
    await expect(
      quoteLink(
        l,
        payer(() => Promise.resolve("")),
      ),
    ).rejects.toThrow(/already been paid/);
    world.balance = 0n;
    world.nonce = 1;
    await expect(
      quoteLink(
        l,
        payer(() => Promise.resolve("")),
      ),
    ).rejects.toThrow(/already been paid/);
    expect(world.quotes).toEqual([]);
  });

  it("pays once, and never offers a second payment after an unclear answer", async () => {
    const l = await link();
    const p = await quoteLink(
      l,
      payer(() => Promise.resolve("")),
    );
    const unclear = payer(() => Promise.reject(new Error("Request timed out")));
    await expect(payWithWallet(p, unclear)).rejects.toThrow(/checks 1Click/);
    const kept = loadPayment(l.to)!;
    expect(kept.askedAt).toBeDefined();
    await expect(
      payWithWallet(
        kept,
        payer(() => Promise.resolve("tx")),
      ),
    ).rejects.toThrow(/already sent/);
    await expect(
      quoteLink(
        l,
        payer(() => Promise.resolve("")),
      ),
    ).rejects.toThrow(/already paid/);
  });

  it("lets the payer try again when the wallet proves nothing went out", async () => {
    const l = await link();
    const p = await quoteLink(
      l,
      payer(() => Promise.resolve("")),
    );
    const declined = Object.assign(new Error("User rejected the request"), {
      code: "USER_REJECTED",
    });
    await expect(
      payWithWallet(
        p,
        payer(() => Promise.reject(declined)),
      ),
    ).rejects.toThrow(/declined/);
    expect(loadPayment(l.to)!.askedAt).toBeUndefined();
    const done = await payWithWallet(
      loadPayment(l.to)!,
      payer(() => Promise.resolve("zectx")),
    );
    expect(done.zcashTx).toBe("zectx");
  });

  it("won't quote again while an earlier payment could still arrive", async () => {
    const l = await link();
    const p = await quoteLink(
      l,
      payer(() => Promise.resolve("")),
    );
    // Asked of the wallet 25 minutes ago, with no txid: past the in-flight window, but the
    // quote is still open and a shielded payment can be slow to show.
    const asked = { ...p, askedAt: Date.now() - 25 * 60_000 };
    store.set(`underpass/pay/mainnet/${l.to.toLowerCase()}`, JSON.stringify(asked));
    await expect(
      quoteLink(
        l,
        payer(() => Promise.resolve("")),
      ),
    ).rejects.toThrow(/may still arrive/);
    world.status = "PROCESSING";
    await expect(
      quoteLink(
        l,
        payer(() => Promise.resolve("")),
      ),
    ).rejects.toThrow(/may still arrive/);
    // Refunded: paying again is safe.
    world.status = "REFUNDED";
    await quoteLink(
      l,
      payer(() => Promise.resolve("")),
    );
    expect(world.quotes).toHaveLength(2);
    // Never deposited and long past its deadline: a late deposit is refunded, so it is safe too.
    const expired = { ...asked, deadline: new Date(Date.now() - 20 * 60_000).toISOString() };
    store.set(`underpass/pay/mainnet/${l.to.toLowerCase()}`, JSON.stringify(expired));
    world.status = "PENDING_DEPOSIT";
    await quoteLink(
      l,
      payer(() => Promise.resolve("")),
    );
    expect(world.quotes).toHaveLength(3);
  });

  it("refuses a quote too close to its deadline", async () => {
    world.deadlineMs = 5 * 60_000;
    const l = await link();
    const p = await quoteLink(
      l,
      payer(() => Promise.resolve("")),
    );
    const send = payer(() => Promise.resolve("tx"));
    await expect(payWithWallet(p, send)).rejects.toThrow(/about to expire/);
    expect(send.signAndSendTransaction).not.toHaveBeenCalled();
  });
});
