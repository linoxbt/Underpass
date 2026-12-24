/**
 * Bridge in with the private-shard hold: the ZEC is parked in the one-time key's
 * Confidential Intents account, then released as BNB to the one-time address at a random
 * time, with one intent the one-time key signs.
 */
import { ONE_CLICK_ASSETS, confidentialAccountId, type InTransfer } from "@underpass/core";
import type { Address } from "viem";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ua from "../../../../../packages/core/src/fixtures/zcash-keys-ua-pair.json";

const OWNER = "0x00000000000000000000000000000000000000aa" as Address;

const world = {
  quotes: [] as Record<string, string | boolean>[],
  status: new Map<string, string>(),
  held: 0n,
  signedBy: [] as string[],
  submitted: 0,
  bnbOut: 21_500_000_000_000_000n,
  /** 1Click's guaranteed minimum, as a share of its quoted amount in basis points. */
  minOutBps: 9_900n,
  /** How long the intent 1Click builds stays valid, past now. */
  intentLifeMs: 600_000,
};

vi.mock("../env", async (orig) => {
  const actual = await orig<typeof import("../env")>();
  return { env: { ...actual.env, NEXT_PUBLIC_ENABLE_HOLD: true } };
});
vi.mock("../network", async () => {
  const { getNetworkConfig } = await import("@underpass/core");
  return { network: getNetworkConfig("mainnet") };
});
vi.mock("./common", async (orig) => {
  const actual = await orig<typeof import("./common")>();
  return { ...actual, poolGasReserve: () => Promise.resolve(1_000_000_000_000_000n) };
});
vi.mock("../confidential", () => ({
  readHeldZec: () => Promise.resolve(world.held),
}));
vi.mock("../oneclick", async (orig) => {
  const actual = await orig<typeof import("../oneclick")>();
  return {
    ...actual,
    getQuote: (body: Record<string, string | boolean>) => {
      world.quotes.push(body);
      const n = world.quotes.length;
      // The direct swap's price, used to size the hold: 1.4 ZEC per quote.
      const amountIn =
        body.swapType === "EXACT_OUTPUT" ? 1_400_000n : BigInt(body.amount as string);
      const amountOut = body.destinationAsset === ONE_CLICK_ASSETS.bnb ? world.bnbOut : amountIn;
      return Promise.resolve({
        depositAddress: `deposit-${String(n)}`,
        amountIn,
        amountOut,
        // 1Click's guaranteed minimum at the 1% slippage Underpass asks for.
        minAmountOut: (amountOut * world.minOutBps) / 10_000n,
        deadline: new Date(Date.now() + 3_600_000).toISOString(),
        seconds: 60,
      });
    },
    getStatus: (deposit: string) =>
      Promise.resolve({ status: world.status.get(deposit) ?? "PENDING_DEPOSIT" }),
    generatePayoutIntent: (depositAddress: string, account: string) =>
      Promise.resolve(
        JSON.stringify({
          verifying_contract: "intents.far",
          signer_id: account,
          deadline: new Date(Date.now() + world.intentLifeMs).toISOString(),
          nonce: "Vij2xgDhEPMXQM52vu4q8xj0MkyeVys1JCQXExqr5PI=", // 32 bytes, as 1Click sends
          intents: [
            {
              intent: "transfer",
              receiver_id: depositAddress,
              tokens: { [ONE_CLICK_ASSETS.zec]: world.held.toString() },
            },
          ],
        }),
      ),
    submitPayoutIntent: async (payload: string, signature: string) => {
      world.submitted++;
      world.signedBy.push(signature);
      void payload;
      return "intent-hash";
    },
  };
});

const { advanceBridgeIn, startBridgeIn, withHoldMargin, roundDownWei } = await import("./in");
const { loadOneTimeKey, saveTransfer } = await import("../transfers");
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
  world.quotes = [];
  world.status = new Map();
  world.held = 0n;
  world.signedBy = [];
  world.submitted = 0;
  world.bnbOut = 21_500_000_000_000_000n;
  world.minOutBps = 9_900n;
  world.intentLifeMs = 600_000;
});

const wallet = {
  shieldedAddress: ua.full,
  transparentAddress: null,
  signAndSendTransaction: vi.fn(() => Promise.resolve("zectx")),
};

describe("bridge in with the hold", () => {
  it("parks the ZEC privately, then releases it as BNB with one signed intent", async () => {
    const t0 = await startBridgeIn(
      { vault },
      { depositWei: 20_000_000_000_000_000n, zcash: wallet, hold: true },
    );
    const key = await loadOneTimeKey(vault, t0.id);
    const account = confidentialAccountId(key!.address);
    expect(t0.facts.holdAccount).toBe(account);

    // A dry direct quote prices it; the real quote parks ZEC (plus margin) in the account.
    const [dry, park] = world.quotes;
    expect(dry).toMatchObject({ dry: true, swapType: "EXACT_OUTPUT" });
    expect(park).toMatchObject({
      dry: false,
      originAsset: ONE_CLICK_ASSETS.zec,
      destinationAsset: ONE_CLICK_ASSETS.zec,
      recipient: account,
      recipientType: "CONFIDENTIAL_INTENTS",
      amount: withHoldMargin(1_400_000n).toString(),
    });
    expect(t0.facts.amountIn).toBe(withHoldMargin(1_400_000n).toString());

    // Paid and swapped in: the transfer holds until its random time.
    let t: InTransfer = { ...t0, step: "swapping" };
    await saveTransfer(vault, t);
    world.status.set("deposit-2", "SUCCESS");
    let r = await advanceBridgeIn({ vault }, t);
    expect(r.transfer.step).toBe("holding");
    const at = r.transfer.facts.payoutAt!;
    expect(at - Date.now()).toBeGreaterThan(2 * 3_600_000 - 5_000);
    expect(at - Date.now()).toBeLessThan(12 * 3_600_000);
    r = await advanceBridgeIn({ vault }, r.transfer);
    expect(r.transfer.step).toBe("holding");
    expect(r.detail).toMatch(/released in about/);

    // Time is up: all the held ZEC is swapped to BNB on the one-time address.
    world.held = 1_428_000n;
    t = { ...r.transfer, facts: { ...r.transfer.facts, payoutAt: Date.now() - 1 } };
    r = await advanceBridgeIn({ vault }, t);
    expect(r.transfer.step).toBe("paying_out");
    const release = world.quotes.at(-1)!;
    expect(release).toMatchObject({
      depositType: "CONFIDENTIAL_INTENTS",
      originAsset: ONE_CLICK_ASSETS.zec,
      destinationAsset: ONE_CLICK_ASSETS.bnb,
      amount: "1428000",
      recipient: key!.address,
      refundTo: account,
    });
    expect(world.submitted).toBe(1);
    expect(world.signedBy[0]).toMatch(/^secp256k1:/);
    expect(r.transfer.facts.payoutIntentHash).toBe("intent-hash");

    // A refunded release goes back to holding and tries again.
    const releaseDeposit = r.transfer.facts.payoutDepositAddress!;
    world.status.set(releaseDeposit, "REFUNDED");
    const refunded = await advanceBridgeIn({ vault }, r.transfer);
    expect(refunded.transfer.step).toBe("holding");

    world.status.set(releaseDeposit, "SUCCESS");
    const done = await advanceBridgeIn({ vault }, r.transfer);
    expect(done.transfer.step).toBe("received");
  });

  it("waits instead of releasing below the agreed BNB, then goes after a day", async () => {
    const t0 = await startBridgeIn(
      { vault },
      { depositWei: 20_000_000_000_000_000n, zcash: wallet, hold: true },
    );
    world.held = 1_428_000n;
    // Agreed 0.021 BNB; the rate fell so the release would give 0.019 (more than 3% less).
    world.bnbOut = 19_000_000_000_000_000n;
    const t: InTransfer = {
      ...t0,
      step: "holding",
      facts: { ...t0.facts, payoutAt: Date.now() - 1 },
    };
    await saveTransfer(vault, t);
    const r = await advanceBridgeIn({ vault }, t);
    expect(r.transfer.step).toBe("holding");
    expect(r.detail).toMatch(/below the 0\.0203\d* you agreed to/);
    expect(world.submitted).toBe(0);

    const late = { ...t, facts: { ...t.facts, payoutAt: Date.now() - 25 * 3_600_000 } };
    const after = await advanceBridgeIn({ vault }, late);
    expect(after.transfer.step).toBe("paying_out");
    expect(world.submitted).toBe(1);
  });

  it("holds the release to 1Click's guaranteed minimum, not its quoted amount", async () => {
    const t0 = await startBridgeIn(
      { vault },
      { depositWei: 20_000_000_000_000_000n, zcash: wallet, hold: true },
    );
    world.held = 1_428_000n;
    // The quoted 0.0215 BNB clears the 3% floor, but 1Click only guarantees 90% of it.
    world.minOutBps = 9_000n;
    const t: InTransfer = {
      ...t0,
      step: "holding",
      facts: { ...t0.facts, payoutAt: Date.now() - 1 },
    };
    await saveTransfer(vault, t);
    const r = await advanceBridgeIn({ vault }, t);
    expect(r.transfer.step).toBe("holding");
    expect(world.submitted).toBe(0);
  });

  it("refuses to sign a release intent that outlives its quote", async () => {
    const t0 = await startBridgeIn(
      { vault },
      { depositWei: 20_000_000_000_000_000n, zcash: wallet, hold: true },
    );
    world.held = 1_428_000n;
    // The quote runs an hour; an intent valid for a day could still fund it after a new quote.
    world.intentLifeMs = 24 * 3_600_000;
    const t: InTransfer = {
      ...t0,
      step: "holding",
      facts: { ...t0.facts, payoutAt: Date.now() - 1 },
    };
    await saveTransfer(vault, t);
    const r = await advanceBridgeIn({ vault }, t);
    expect(r.transfer.step).toBe("failed");
    expect(r.transfer.error).toMatch(/stays valid after its quote expires/);
    expect(world.submitted).toBe(0);
  });

  it("refunds the parked ZEC into the hold account, naming no Zcash address of the payer's", async () => {
    const t0 = await startBridgeIn(
      { vault },
      { depositWei: 20_000_000_000_000_000n, zcash: wallet, hold: true },
    );
    const account = t0.facts.holdAccount!;
    const park = world.quotes.at(-1)!;
    expect(park).toMatchObject({
      dry: false,
      refundTo: account,
      refundType: "CONFIDENTIAL_INTENTS",
    });
    // Only the dry pricing quote, which 1Click doesn't publish, carries the refund address.
    expect(world.quotes.filter((q) => !q.dry && JSON.stringify(q).includes(ua.full))).toEqual([]);
    expect(t0.facts.refundToAccount).toBe(true);

    // 1Click refunds it into the account: released to BNB as planned.
    let t: InTransfer = { ...t0, step: "swapping" };
    await saveTransfer(vault, t);
    world.status.set("deposit-2", "REFUNDED");
    let r = await advanceBridgeIn({ vault }, t);
    expect(r.transfer.step).toBe("holding");
    expect(r.transfer.facts.refundedToAccount).toBe(true);

    // A short payment came back short: the floor shrinks with it, so the release goes.
    world.held = BigInt(t0.facts.amountIn!) / 2n;
    world.bnbOut = 10_750_000_000_000_000n;
    t = { ...r.transfer, facts: { ...r.transfer.facts, payoutAt: Date.now() - 1 } };
    r = await advanceBridgeIn({ vault }, t);
    expect(r.transfer.step).toBe("paying_out");
    expect(world.submitted).toBe(1);
  });

  it("counts the wait for a better rate from the first try, through refunded releases", async () => {
    const t0 = await startBridgeIn(
      { vault },
      { depositWei: 20_000_000_000_000_000n, zcash: wallet, hold: true },
    );
    world.held = 1_428_000n;
    const first = Date.now() - 25 * 3_600_000;
    let t: InTransfer = { ...t0, step: "holding", facts: { ...t0.facts, payoutAt: first } };
    await saveTransfer(vault, t);
    let r = await advanceBridgeIn({ vault }, t);
    expect(r.transfer.step).toBe("paying_out");
    // The quote's own amount is kept, so a reload shows what this release promised.
    expect(r.transfer.facts.payoutQuotedOut).toBe(world.bnbOut.toString());
    world.status.set(r.transfer.facts.payoutDepositAddress!, "REFUNDED");
    r = await advanceBridgeIn({ vault }, r.transfer);
    expect(r.transfer.step).toBe("holding");
    expect(r.transfer.facts.holdSince).toBe(first);
    // The rate fell 10%: past a day since the first try, the wider limit applies at once.
    world.bnbOut = 19_000_000_000_000_000n;
    t = { ...r.transfer, facts: { ...r.transfer.facts, payoutAt: Date.now() - 1 } };
    r = await advanceBridgeIn({ vault }, t);
    expect(r.transfer.step).toBe("paying_out");
    expect(world.submitted).toBe(2);
  });

  it("shows what a release found after a reload promised", async () => {
    const t0 = await startBridgeIn(
      { vault },
      { depositWei: 20_000_000_000_000_000n, zcash: wallet, hold: true },
    );
    world.held = 0n;
    world.status.set("deposit-9", "PROCESSING");
    const t: InTransfer = {
      ...t0,
      step: "holding",
      facts: {
        ...t0.facts,
        payoutAt: Date.now() - 1,
        payoutDepositAddress: "deposit-9",
        payoutQuotedAt: Date.now(),
        payoutQuotedOut: "20100000000000000",
      },
    };
    await saveTransfer(vault, t);
    const r = await advanceBridgeIn({ vault }, t);
    expect(r.transfer.step).toBe("paying_out");
    expect(r.transfer.facts.amountOut).toBe("20100000000000000");
    // The agreement stays as it was, so a refund of this release can't lower the next floor.
    expect(r.transfer.facts.agreedOut).toBe(t0.facts.amountOut);
  });

  it("deposits a held arrival on a round grid", () => {
    expect(roundDownWei(21_734_567_890_123_456n)).toBe(21_000_000_000_000_000n);
    expect(roundDownWei(-1n)).toBe(0n);
  });
});
