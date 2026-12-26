/**
 * Pay a group: one shielded payment into a private-shard account, then each person is paid
 * an exact amount on BNB Chain from it, one signed intent each, and the leftover ZEC goes
 * back to the payer's shielded address.
 */
import {
  ONE_CLICK_ASSETS,
  confidentialAccountId,
  groupFundAmount,
  type InTransfer,
} from "@underpass/core";
import type { Address } from "viem";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ua from "../../../../../packages/core/src/fixtures/zcash-keys-ua-pair.json";

const OWNER = "0x00000000000000000000000000000000000000aa" as Address;
const A = "0x45871699c502aAcde4B3F83B51023c364cB7B07F";
const B = "0x5b861dfc817daeb8322f67B70AA97C54CaDc8B74";
const E17 = 10n ** 17n;

const world = {
  quotes: [] as Record<string, string | boolean>[],
  status: new Map<string, string>(),
  intentAmount: new Map<string, bigint>(),
  held: 0n,
  submitted: 0,
  perPayout: 500_000n,
  linkStates: new Map<string, "open" | "paid" | "collected">(),
  /** When set, 1Click's intent asks for this much ZEC whatever the quote said. */
  greedy: undefined as bigint | undefined,
  /** 1Click's guaranteed minimum, as a share of its quoted amount in basis points. */
  minOutBps: 9_900n,
  /** How long the intent 1Click builds stays valid, past now. */
  intentLifeMs: 600_000,
  /** When set, submitting an intent gets no answer. */
  submitFails: false,
  /** 1Click's own words when it refuses a quote. */
  quoteRefusal: undefined as string | undefined,
};

vi.mock("../env", async (orig) => {
  const actual = await orig<typeof import("../env")>();
  return { env: { ...actual.env, NEXT_PUBLIC_ENABLE_HOLD: true } };
});
vi.mock("../network", async () => {
  const { getNetworkConfig } = await import("@underpass/core");
  return { network: getNetworkConfig("mainnet") };
});
vi.mock("./pay", async (orig) => {
  const actual = await orig<typeof import("./pay")>();
  return {
    ...actual,
    linkState: (to: string) => Promise.resolve(world.linkStates.get(to) ?? "open"),
  };
});
vi.mock("./common", async (orig) => {
  const actual = await orig<typeof import("./common")>();
  return { ...actual, poolGasReserve: () => Promise.resolve(225_000_000_000_000n) };
});
vi.mock("../confidential", () => ({ readHeldZec: () => Promise.resolve(world.held) }));
vi.mock("../oneclick", async (orig) => {
  const actual = await orig<typeof import("../oneclick")>();
  return {
    ...actual,
    getQuote: (body: Record<string, string | boolean>) => {
      world.quotes.push(body);
      if (world.quoteRefusal) {
        return Promise.reject(
          new actual.OneClickError("1Click can't quote this.", false, 400, world.quoteRefusal),
        );
      }
      const depositAddress = `deposit-${String(world.quotes.length)}`;
      const amountIn =
        body.swapType === "EXACT_OUTPUT" ? world.perPayout : BigInt(body.amount as string);
      world.intentAmount.set(depositAddress, amountIn);
      return Promise.resolve({
        depositAddress,
        amountIn,
        amountOut: BigInt(body.amount as string),
        minAmountOut: (BigInt(body.amount as string) * world.minOutBps) / 10_000n,
        deadline: new Date(Date.now() + 3_600_000).toISOString(),
        seconds: 60,
      });
    },
    getStatus: (deposit: string) =>
      Promise.resolve({
        status: world.status.get(deposit) ?? "PENDING_DEPOSIT",
        payoutTxHash: world.status.get(deposit) === "SUCCESS" ? `0xpaid-${deposit}` : undefined,
      }),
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
              tokens: {
                [ONE_CLICK_ASSETS.zec]: (
                  world.greedy ??
                  world.intentAmount.get(depositAddress) ??
                  0n
                ).toString(),
              },
            },
          ],
        }),
      ),
    submitPayoutIntent: () => {
      if (world.submitFails) return Promise.reject(new Error("The answer was lost."));
      world.submitted++;
      return Promise.resolve(`intent-${String(world.submitted)}`);
    },
  };
});

const {
  startGroupPay,
  quoteGroup,
  startPocket,
  addPocketSpend,
  payFromPocket,
  closePocket,
  cancelPayment,
  payRestNow,
  acceptHigherPrice,
} = await import("./group");
const { advanceBridgeIn } = await import("./in");
const { loadOneTimeKey, loadTransfer, saveTransfer } = await import("../transfers");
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
  world.intentAmount = new Map();
  world.held = 0n;
  world.submitted = 0;
  world.perPayout = 500_000n;
  world.linkStates = new Map();
  world.greedy = undefined;
  world.minOutBps = 9_900n;
  world.intentLifeMs = 600_000;
  world.quoteRefusal = undefined;
  world.submitFails = false;
});

const zcash = { shieldedAddress: ua.full, transparentAddress: null };
const payees = [
  { to: A, amount: 3n * E17 },
  { to: B.toLowerCase(), amount: 35n * 10n ** 16n },
];

async function run(t: InTransfer, times = 1): Promise<InTransfer> {
  let cur = t;
  for (let i = 0; i < times; i++) cur = (await advanceBridgeIn({ vault }, cur)).transfer;
  return cur;
}

/** Starts a group of two and takes it to paying_group with the ZEC in the account. */
async function funded(spread = false): Promise<InTransfer> {
  const t0 = await startGroupPay({ vault }, { payees, token: "USDT", zcash, spread });
  world.status.set(t0.facts.oneClickDepositAddress ?? "", "PROCESSING");
  let t = await run(t0); // funding → swapping
  world.status.set(t0.facts.oneClickDepositAddress ?? "", "SUCCESS");
  t = await run(t); // swapping → paying_group
  world.held = groupFundAmount(2n * world.perPayout);
  return t;
}

describe("pay a group", () => {
  it("quotes each exact payout from a private account and funds the sum plus 3%", async () => {
    const { perPerson, total } = await quoteGroup({ payees, token: "USDT" });
    expect(perPerson).toEqual([500_000n, 500_000n]);
    expect(total).toBe(groupFundAmount(1_000_000n));
    for (const q of world.quotes) {
      expect(q).toMatchObject({
        dry: true,
        swapType: "EXACT_OUTPUT",
        depositType: "CONFIDENTIAL_INTENTS",
        destinationAsset: ONE_CLICK_ASSETS.usdtBsc,
      });
    }
  });

  it("starts with one shielded payment into the one-time key's private account", async () => {
    const t = await startGroupPay({ vault }, { payees, token: "USDT", zcash });
    const key = await loadOneTimeKey(vault, t.id);
    const fund = world.quotes.at(-1);
    expect(fund).toMatchObject({
      dry: false,
      originAsset: ONE_CLICK_ASSETS.zec,
      destinationAsset: ONE_CLICK_ASSETS.zec,
      recipientType: "CONFIDENTIAL_INTENTS",
      recipient: confidentialAccountId(key?.address as Address),
      amount: groupFundAmount(1_000_000n).toString(),
    });
    expect(t.step).toBe("funding");
    expect(t.facts.group?.map((p) => [p.to, p.amount, p.status])).toEqual([
      [A, "300000000000000000", "pending"],
      [B, "350000000000000000", "pending"],
    ]);
    expect(t.facts.groupToken).toBe("USDT");
    expect(t.facts.groupRestTo).toBeTruthy();
    expect(t.facts.oneTimeBscAddress).toBeUndefined();
  });

  it("refuses a bad group before quoting anything", async () => {
    await expect(
      startGroupPay(
        { vault },
        {
          payees: [
            { to: A, amount: 1n },
            { to: A, amount: 2n },
          ],
          token: "BNB",
          zcash,
        },
      ),
    ).rejects.toThrow(/already in the list/);
    expect(world.quotes).toHaveLength(0);
  });

  it("pays everyone at once, exactly, one intent each, then keeps the small rest", async () => {
    let t = await funded();
    expect(t.step).toBe("paying_group");
    const planned = world.quotes.length;

    const r = await advanceBridgeIn({ vault }, t); // both: quote, sign, submit
    t = r.transfer;
    expect(t.facts.group?.map((p) => p.status)).toEqual(["sent", "sent"]);
    expect(world.submitted).toBe(2);
    expect(r.waitMs).toBeLessThanOrEqual(8_000);
    expect(world.quotes.slice(planned)).toMatchObject([
      { dry: false, swapType: "EXACT_OUTPUT", amount: "300000000000000000", recipient: A },
      { dry: false, swapType: "EXACT_OUTPUT", amount: "350000000000000000", recipient: B },
    ]);
    for (const q of world.quotes.slice(planned)) {
      expect(q.refundType).toBe("CONFIDENTIAL_INTENTS");
    }
    for (const p of t.facts.group ?? []) world.status.set(p.depositAddress ?? "", "SUCCESS");
    world.held -= 2n * world.perPayout; // the margin is left, below the return floor
    t = await run(t);
    expect(t.facts.group?.map((p) => p.status)).toEqual(["paid", "paid"]);
    expect(t.facts.group?.[0]?.payoutTx).toMatch(/^0xpaid-/);
    t = await run(t);
    expect(t.step).toBe("paid");
    expect(t.history.at(-1)?.note).toMatch(/stays in the private account/);
    expect(world.submitted).toBe(2);
  });

  it("pays thirty people in two passes, each once", async () => {
    const many = Array.from({ length: 30 }, (_, i) => ({
      to: `0x${String(i + 1).padStart(40, "0")}`,
      amount: BigInt(i + 1) * E17,
    }));
    const t0 = await startGroupPay({ vault }, { payees: many, token: "USDT", zcash });
    world.status.set(t0.facts.oneClickDepositAddress ?? "", "SUCCESS");
    let t = await run(t0, 2);
    world.held = groupFundAmount(30n * world.perPayout);
    t = await run(t);
    expect(world.submitted).toBe(30);
    const deposits = (t.facts.group ?? []).map((p) => p.depositAddress ?? "");
    expect(new Set(deposits).size).toBe(30);
    const saved = (await loadTransfer(vault, t.id)) as InTransfer;
    expect(saved.facts.group?.every((p) => p.status === "sent" && p.intentHash)).toBe(true);
    for (const d of deposits) world.status.set(d, "SUCCESS");
    t = await run(t);
    expect(t.facts.group?.every((p) => p.status === "paid")).toBe(true);
    expect(world.submitted).toBe(30);
  });

  it("refuses a thirty-first person", async () => {
    const many = Array.from({ length: 31 }, (_, i) => ({
      to: `0x${String(i + 1).padStart(40, "0")}`,
      amount: E17,
    }));
    await expect(quoteGroup({ payees: many, token: "USDT" })).rejects.toThrow(/at most 30/);
  });

  it("lets nobody hold up the others: one refunded is paid again, the rest are done", async () => {
    let t = await funded();
    t = await run(t);
    const [one, two] = t.facts.group ?? [];
    world.status.set(one?.depositAddress ?? "", "REFUNDED");
    world.status.set(two?.depositAddress ?? "", "SUCCESS");
    world.held -= world.perPayout;
    t = await run(t);
    expect(t.facts.group?.[1]?.status).toBe("paid");
    expect(t.facts.group?.[0]).toMatchObject({ status: "sent", attempts: 1 });
    expect(t.facts.group?.[0]?.depositAddress).not.toBe(one?.depositAddress);
    expect(world.submitted).toBe(3);
  });

  it("never spends what is already on its way: a short balance pays who it covers", async () => {
    let t = await funded();
    world.held = 2n * world.perPayout - 1n;
    t = await run(t);
    expect(t.facts.group?.map((p) => p.status)).toEqual(["sent", "pending"]);
    // The first payment has not left the balance yet; the same ZEC must not be promised again.
    t = await run(t);
    expect(world.submitted).toBe(1);
    world.status.set(t.facts.group?.[0]?.depositAddress ?? "", "SUCCESS");
    world.held = world.perPayout;
    t = await run(t);
    expect(t.facts.group?.map((p) => p.status)).toEqual(["paid", "sent"]);
  });

  it("saves every deposit address before the first intent, so a crash pays nobody twice", async () => {
    let t = await funded();
    world.submitFails = true; // the answer to every submit is lost
    t = await run(t);
    const saved = (await loadTransfer(vault, t.id)) as InTransfer;
    const deposits = (saved.facts.group ?? []).map((p) => p.depositAddress);
    expect(deposits.every(Boolean)).toBe(true);
    world.submitFails = false;
    const quotes = world.quotes.length;
    // The intents may be with 1Click: nothing is quoted or sent again while they can land.
    expect(saved.step).toBe("paying_group");
    t = await run(saved, 2);
    expect(world.quotes).toHaveLength(quotes);
    for (const d of deposits) world.status.set(d ?? "", "SUCCESS");
    world.held = 0n;
    t = await run(t, 3);
    expect(t.facts.group?.map((p) => p.status)).toEqual(["paid", "paid"]);
    expect(world.quotes).toHaveLength(quotes);
  });

  it("spread out, signs nothing for a person until their random time", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      let t = await funded(true);
      const landed = Date.now();
      t = await run(t); // draws the first gap
      const first = t.facts.groupNextAt ?? 0;
      expect(first - landed).toBeGreaterThanOrEqual(5 * 60_000);
      expect(first - landed).toBeLessThanOrEqual(30 * 60_000);
      const waiting = await advanceBridgeIn({ vault }, t);
      expect(waiting.detail).toMatch(/person 1 of 2 in about \d+ min/);
      expect(waiting.waitMs).toBeLessThanOrEqual(60_000);
      expect(world.submitted).toBe(0);

      vi.setSystemTime(first);
      t = await run(t); // person 1 goes out
      expect(world.submitted).toBe(1);
      world.status.set(t.facts.group?.[0]?.depositAddress ?? "", "SUCCESS");
      t = await run(t); // paid: a new gap is drawn and saved, so a reload keeps it
      const second = t.facts.groupNextAt ?? 0;
      expect(second - first).toBeGreaterThanOrEqual(5 * 60_000);
      expect((await loadTransfer(vault, t.id))?.facts).toMatchObject({ groupNextAt: second });
      t = await run(t, 3);
      expect(world.submitted).toBe(1);

      t = await payRestNow({ vault }, t.id);
      expect(t.facts.groupSpread).toBeUndefined();
      t = await run(t);
      expect(world.submitted).toBe(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("draws a new time when the device's clock has moved far back", async () => {
    let t = await funded(true);
    t = { ...t, facts: { ...t.facts, groupNextAt: Date.now() + 9 * 3_600_000 } };
    await saveTransfer(vault, t);
    t = await run(t);
    expect((t.facts.groupNextAt ?? 0) - Date.now()).toBeLessThanOrEqual(30 * 60_000);
    expect(world.submitted).toBe(0);
  });

  it("prices twenty people, asking once for each different amount", async () => {
    const many = Array.from({ length: 20 }, (_, i) => ({
      to: `0x${String(i + 1).padStart(40, "0")}`,
      amount: BigInt(1 + (i % 7)) * E17,
    }));
    const r = await quoteGroup({ payees: many, token: "USDT", spread: true });
    expect(world.quotes).toHaveLength(7);
    expect(r.perPerson).toHaveLength(20);
    expect(r.total).toBe((20n * 500_000n * 105n) / 100n);
  });

  it("sends a worthwhile leftover back to the payer's shielded address", async () => {
    let t = await funded();
    const everyonePaid = (t.facts.group ?? []).map((p) => ({ ...p, status: "paid" as const }));
    t = { ...t, facts: { ...t.facts, group: everyonePaid } };
    await saveTransfer(vault, t);
    world.held = 1_000_000n;
    t = await run(t);
    expect(t.facts.groupRest?.status).toBe("sent");
    expect(world.quotes.at(-1)).toMatchObject({
      destinationAsset: ONE_CLICK_ASSETS.zec,
      amount: "1000000",
      recipient: t.facts.groupRestTo,
    });
    world.status.set(t.facts.groupRest?.depositAddress ?? "", "SUCCESS");
    t = await run(t);
    expect(t.step).toBe("paid");
    expect(t.facts.groupRest?.status).toBe("paid");
  });

  it("signs no payout that costs far more than planned until the user accepts the price", async () => {
    let t = await funded();
    expect(t.facts.group?.[0]?.quotedIn).toBe("500000");
    // The rate moved 10% against the payer; the account still covers it, but the plan said
    // 500,000 zat a person.
    world.perPayout = 550_000n;
    t = await run(t);
    expect(world.submitted).toBe(0);
    expect(t.facts.group?.[0]?.status).toBe("pending");
    expect(t.facts.group?.[0]?.floorSince).toBeTypeOf("number");
    expect(t.facts.groupCostNow).toEqual({ index: 0, amountIn: "550000" });
    // A day on, the limit is not widened on its own: everyone still waits for the user.
    world.held = 1_200_000n;
    const group = (t.facts.group ?? []).map((p) => ({
      ...p,
      floorSince: Date.now() - 25 * 3_600_000,
    }));
    t = { ...t, facts: { ...t.facts, group } };
    await saveTransfer(vault, t);
    t = await run(t);
    expect(world.submitted).toBe(0);
    // Only the price the user was shown is accepted.
    await expect(acceptHigherPrice({ vault }, t.id, 0, "600000")).rejects.toThrow(/price changed/);
    await expect(acceptHigherPrice({ vault }, t.id, 1, "550000")).rejects.toThrow(/price changed/);
    t = await acceptHigherPrice({ vault }, t.id, 0, "550000");
    expect(t.facts.group?.[0]?.quotedIn).toBe("550000");
    expect(t.facts.group?.[0]?.floorSince).toBeUndefined();
    expect(t.facts.groupCostNow).toBeUndefined();
    t = await run(t);
    expect(t.facts.group?.map((p) => p.status)).toEqual(["sent", "pending"]);
    expect(t.facts.groupCostNow).toEqual({ index: 1, amountIn: "550000" });
    // Within 3% of the plan the other one goes too.
    world.perPayout = 510_000n;
    t = await run(t);
    expect(world.submitted).toBe(2);
    expect(t.facts.groupCostNow).toBeUndefined();
  });

  it("takes a payment's first live quote as its plan when it was planned without one", async () => {
    let t = await funded();
    // An older group, planned before costs were kept.
    const group = (t.facts.group ?? []).map((p) => {
      const q = { ...p };
      delete q.quotedIn;
      return q;
    });
    t = { ...t, facts: { ...t.facts, group } };
    await saveTransfer(vault, t);
    t = await run(t);
    expect(world.submitted).toBe(2);
    expect(t.facts.group?.map((p) => p.quotedIn)).toEqual(["500000", "500000"]);
  });

  it("refunds a group's funding into the one-time account, never to the payer's address", async () => {
    const t0 = await startGroupPay({ vault }, { payees, token: "USDT", zcash });
    const key = await loadOneTimeKey(vault, t0.id);
    const account = confidentialAccountId(key?.address as Address);
    const fund = world.quotes.at(-1);
    expect(fund).toMatchObject({ refundTo: account, refundType: "CONFIDENTIAL_INTENTS" });
    expect(JSON.stringify(world.quotes)).not.toContain(ua.full.slice(0, 20));
    expect(t0.facts.refundToAccount).toBe(true);
    // 1Click refunds it into the account: nobody is paid, all of it goes back to Zcash.
    world.status.set(t0.facts.oneClickDepositAddress ?? "", "PROCESSING");
    let t = await run(t0);
    world.status.set(t0.facts.oneClickDepositAddress ?? "", "REFUNDED");
    t = await run(t);
    expect(t.step).toBe("paying_group");
    expect(t.facts.refundedToAccount).toBe(true);
    expect(t.facts.group?.every((p) => p.status === "skipped" && p.cancelled)).toBe(true);
    world.held = 900_000n;
    t = await run(t);
    expect(world.quotes.at(-1)).toMatchObject({
      destinationAsset: ONE_CLICK_ASSETS.zec,
      amount: "900000",
    });
    expect(t.facts.groupRest?.status).toBe("sent");
    world.status.set(t.facts.groupRest?.depositAddress ?? "", "SUCCESS");
    t = await run(t);
    expect(t.step).toBe("paid");
    expect(t.history.at(-1)?.note).toMatch(/refunded the payment/);
  });

  it("keeps the transparent refund only for a payer who has nothing shielded and agreed", async () => {
    const transparentOnly = { shieldedAddress: null, transparentAddress: "t1TransparentOnly" };
    await expect(
      startGroupPay({ vault }, { payees, token: "USDT", zcash: transparentOnly }),
    ).rejects.toThrow();
    const t = await startGroupPay(
      { vault },
      { payees, token: "USDT", zcash: transparentOnly, allowTransparentRefund: true },
    );
    expect(world.quotes.at(-1)).toMatchObject({
      refundTo: "t1TransparentOnly",
      refundType: "ORIGIN_CHAIN",
    });
    expect(t.facts.refundToAccount).toBeUndefined();
    expect(t.facts.groupRestTo).toBeUndefined();
  });

  it("returns no leftover that 1Click would deliver far less of", async () => {
    let t = await funded();
    const everyonePaid = (t.facts.group ?? []).map((p) => ({ ...p, status: "paid" as const }));
    t = { ...t, facts: { ...t.facts, group: everyonePaid } };
    await saveTransfer(vault, t);
    world.held = 1_000_000n;
    world.minOutBps = 8_000n; // far below the amount less 1Click's fee
    t = await run(t);
    expect(t.facts.groupRest?.status).not.toBe("sent");
    expect(t.facts.groupRestFloorSince).toBeTypeOf("number");
    expect(world.submitted).toBe(0);
    world.minOutBps = 9_900n;
    t = await run(t);
    expect(t.facts.groupRest?.status).toBe("sent");
  });

  it("signs no payout intent that stays valid after its quote ends", async () => {
    let t = await funded();
    // The quote runs an hour; an intent valid for a day could pay the person twice.
    world.intentLifeMs = 24 * 3_600_000;
    t = await run(t);
    expect(world.submitted).toBe(0);
    expect(t.step).toBe("failed");
    expect(t.error).toMatch(/stays valid after its quote expires/);
  });

  it("refuses an intent that would move more than the payment costs", async () => {
    let t = await funded();
    world.greedy = world.held; // a faulty 1Click asks for the whole account
    t = await run(t);
    // Nothing is signed or sent: the transfer stops with the ZEC still in the account.
    expect(world.submitted).toBe(0);
    expect(t.step).toBe("failed");
    expect(t.facts.group?.[0]?.intentHash).toBeUndefined();
  });

  it("refuses paying one of this browser's own one-time addresses", async () => {
    const { createPayLink } = await import("./in");
    const l = await createPayLink({ vault }, { depositWei: 2n * 10n ** 16n });
    await expect(
      startGroupPay(
        { vault },
        { payees: [{ to: l.facts.oneTimeBscAddress as string, amount: E17 }], token: "BNB", zcash },
      ),
    ).rejects.toThrow(/one-time addresses/);
  });

  it("skips a person nothing was signed for, and pays the rest", async () => {
    let t = await funded();
    world.held = world.perPayout - 1n; // the first payment waits for the rate
    t = await run(t);
    expect(t.facts.group?.[0]?.status).toBe("pending");
    t = await cancelPayment({ vault }, t.id, 0);
    expect(t.facts.group?.[0]).toMatchObject({ status: "skipped", cancelled: true });
    world.held = 2n * world.perPayout;
    t = await run(t);
    expect(t.facts.group?.[1]?.status).toBe("sent");
    // A payment on its way can't be cancelled.
    await expect(cancelPayment({ vault }, t.id, 1)).rejects.toThrow(/on its way/);
  });

  it("quotes a refunded leftover return again, then stops with the ZEC kept", async () => {
    let t = await funded();
    const everyonePaid = (t.facts.group ?? []).map((p) => ({ ...p, status: "paid" as const }));
    t = { ...t, facts: { ...t.facts, group: everyonePaid } };
    await saveTransfer(vault, t);
    world.held = 1_000_000n;
    for (let i = 1; i < 3; i++) {
      t = await run(t);
      expect(t.facts.groupRest?.status).toBe("sent");
      world.status.set(t.facts.groupRest?.depositAddress ?? "", "REFUNDED");
      t = await run(t);
      expect(t.step).toBe("paying_group");
      expect(t.facts.groupRestAttempts).toBe(i);
    }
    t = await run(t);
    world.status.set(t.facts.groupRest?.depositAddress ?? "", "REFUNDED");
    t = await run(t);
    expect(t.step).toBe("failed");
    expect(t.error).toMatch(/still in the private account/);
  });

  it("records ZEC too small to send back, so its key can recover it", async () => {
    let t = await funded();
    const everyonePaid = (t.facts.group ?? []).map((p) => ({ ...p, status: "paid" as const }));
    t = { ...t, facts: { ...t.facts, group: everyonePaid } };
    await saveTransfer(vault, t);
    world.held = 50_000n;
    t = await run(t);
    expect(t.step).toBe("paid");
    expect(t.facts.groupLeft).toBe("50000");
  });

  it("ends as paid when 1Click calls the leftover too low, and stops on any other refusal", async () => {
    let t = await funded();
    const everyonePaid = (t.facts.group ?? []).map((p) => ({ ...p, status: "paid" as const }));
    t = { ...t, facts: { ...t.facts, group: everyonePaid } };
    await saveTransfer(vault, t);
    world.held = 150_000n;
    world.quoteRefusal = "No liquidity available";
    const stopped = await run(t);
    expect(stopped.step).not.toBe("paid");
    expect(stopped.facts.groupLeft).toBeUndefined();
    world.quoteRefusal = "Amount is too low for bridge, try at least 165657";
    const ended = await run(t);
    expect(ended.step).toBe("paid");
    expect(ended.facts.groupLeft).toBe("150000");
    expect(world.submitted).toBe(0);
  });

  it("waits, signing nothing, when the account can't cover the next payment", async () => {
    let t = await funded();
    world.held = world.perPayout - 1n;
    const r = await advanceBridgeIn({ vault }, t);
    t = r.transfer;
    expect(world.submitted).toBe(0);
    expect(t.facts.group?.[0]?.status).toBe("pending");
    expect(r.detail).toMatch(/Waiting for the rate/);
  });

  it("after a reload, tracks a quoted payment already in flight instead of paying twice", async () => {
    let t = await funded();
    const group = (t.facts.group ?? []).map((p, i) =>
      i === 0 ? { ...p, depositAddress: "deposit-lost", quotedAt: Date.now() } : p,
    );
    t = { ...t, facts: { ...t.facts, group } };
    await saveTransfer(vault, t);
    world.status.set("deposit-lost", "PROCESSING");
    t = await run(t);
    expect(t.facts.group?.[0]).toMatchObject({ status: "sent", depositAddress: "deposit-lost" });
    expect(world.submitted).toBe(1); // the other person only
  });

  it("after a reload, waits out a quote whose intent may still land, then pays once", async () => {
    let t = await funded();
    // Quoted 10 minutes ago, nothing recorded since: the intent may be with 1Click's solver.
    const quotedAt = Date.now() - 10 * 60_000;
    const quoteDeadline = new Date(quotedAt + 30 * 60_000).toISOString();
    const lost = (at: number, deadline: string) =>
      (t.facts.group ?? []).map((p, i) =>
        i === 0
          ? { ...p, depositAddress: "deposit-lost", quotedAt: at, quoteDeadline: deadline }
          : p,
      );
    t = { ...t, facts: { ...t.facts, group: lost(quotedAt, quoteDeadline) } };
    await saveTransfer(vault, t);
    world.status.set("deposit-lost", "PENDING_DEPOSIT");
    const quotesBefore = world.quotes.length;
    t = await run(t);
    // The other person is paid; the one whose intent may still land is left alone.
    expect(world.submitted).toBe(1);
    expect(world.quotes).toHaveLength(quotesBefore + 1);
    expect(t.facts.group?.[0]).toMatchObject({ status: "pending", depositAddress: "deposit-lost" });
    // Past the deadline and its margin, a late intent would be refunded: quote and pay again.
    const old = Date.now() - 40 * 60_000;
    t = {
      ...t,
      facts: { ...t.facts, group: lost(old, new Date(old + 30 * 60_000).toISOString()) },
    };
    await saveTransfer(vault, t);
    t = await run(t);
    expect(t.facts.group?.[0]?.status).toBe("sent");
    expect(t.facts.group?.[0]?.depositAddress).not.toBe("deposit-lost");
  });

  it("pays an invoice like a person, and refuses one already paid or asked for in USDT", async () => {
    const invoice = [{ to: A, amount: 20_225_000_000_000_000n, invoice: true }];
    await expect(
      startGroupPay({ vault }, { payees: invoice, token: "USDT", zcash }),
    ).rejects.toThrow(/Invoices are paid in BNB/);
    world.linkStates.set(A, "paid");
    await expect(
      startGroupPay({ vault }, { payees: invoice, token: "BNB", zcash }),
    ).rejects.toThrow(/Invoice 1 is already paid/);
    expect(world.quotes).toHaveLength(0);
    world.linkStates.delete(A);
    const t = await startGroupPay({ vault }, { payees: invoice, token: "BNB", zcash });
    expect(t.facts.group?.[0]).toMatchObject({ to: A, invoice: true, status: "pending" });
  });

  it("skips an invoice someone else paid before its turn, and pays the rest", async () => {
    const t0 = await startGroupPay(
      { vault },
      {
        payees: [
          { to: A, amount: 20_225_000_000_000_000n, invoice: true },
          { to: B, amount: 10n ** 15n },
        ],
        token: "BNB",
        zcash,
      },
    );
    world.status.set(t0.facts.oneClickDepositAddress ?? "", "SUCCESS");
    let t = await run(t0, 2);
    expect(t.step).toBe("paying_group");
    world.held = 2_000_000n;
    world.linkStates.set(A, "paid");
    t = await run(t);
    expect(t.facts.group?.[0]?.status).toBe("skipped");
    expect(world.submitted).toBe(1);
    expect(t.facts.group?.[1]?.status).toBe("sent");
    expect(world.quotes.at(-1)).toMatchObject({ recipient: B });
  });
});

describe("Pocket", () => {
  /** Fills a Pocket of 0.01 ZEC and takes it to the pocket step with the ZEC in the account. */
  async function filled(): Promise<InTransfer> {
    const t0 = await startPocket({ vault }, { amountZec: 1_000_000n, zcash });
    expect(world.quotes[0]).toMatchObject({
      amount: "1000000",
      recipientType: "CONFIDENTIAL_INTENTS",
    });
    world.status.set(t0.facts.oneClickDepositAddress ?? "", "SUCCESS");
    const t = await run(t0, 2);
    expect(t.step).toBe("pocket");
    world.held = 1_000_000n;
    return t;
  }
  const reload = async (t: InTransfer) => (await loadTransfer(vault, t.id)) as InTransfer;

  it("pays a whole list from the Pocket at once, with no Zcash payment to wait for", async () => {
    let t = await filled();
    world.held = 2_000_000n;
    const before = world.quotes.length;
    t = await payFromPocket({ vault }, t.id, { payees, token: "USDT" });
    expect(t.facts.group?.map((p) => [p.to, p.token, p.quotedIn])).toEqual([
      [A, "USDT", "500000"],
      [B, "USDT", "500000"],
    ]);
    t = await run(t);
    expect(world.submitted).toBe(2);
    for (const q of world.quotes.slice(before)) expect(q.recipientType).toBe("DESTINATION_CHAIN");
    // Another list waits for this one.
    await expect(
      payFromPocket({ vault }, t.id, { payees: [{ to: OWNER, amount: E17 }], token: "USDT" }),
    ).rejects.toThrow(/last spend/);
    for (const p of t.facts.group ?? []) world.status.set(p.depositAddress ?? "", "SUCCESS");
    world.held = 1_000_000n;
    t = await run(t);
    expect(t.facts.group?.every((p) => p.status === "paid")).toBe(true);
    // The Pocket stays open for the next one.
    t = await run(t);
    expect(t.step).toBe("pocket");
    t = await payFromPocket({ vault }, t.id, {
      payees: [{ to: OWNER, amount: E17 }],
      token: "BNB",
      perPerson: [500_000n],
    });
    expect(t.facts.group).toHaveLength(3);
    t = await run(t);
    expect(world.submitted).toBe(3);
  });

  it("pays a list from the Pocket at random times when asked to", async () => {
    let t = await filled();
    t = await payFromPocket({ vault }, t.id, { payees, token: "USDT", spread: true });
    t = await run(t);
    expect(world.submitted).toBe(0);
    expect(t.facts.groupNextAt).toBeGreaterThan(Date.now());
  });

  it("refuses a Pocket below the minimum or without a shielded address", async () => {
    await expect(startPocket({ vault }, { amountZec: 1_000n, zcash })).rejects.toThrow(/at least/);
    // Below the least leftover Underpass sends back, an unspent Pocket couldn't be emptied.
    await expect(startPocket({ vault }, { amountZec: 150_000n, zcash })).rejects.toThrow(
      /at least/,
    );
    await expect(
      startPocket(
        { vault },
        {
          amountZec: 1_000_000n,
          zcash: { shieldedAddress: null, transparentAddress: "t1x" },
          allowTransparentRefund: true,
        },
      ),
    ).rejects.toThrow(/shielded/);
  });

  it("holds the ZEC and sends nothing until the user spends", async () => {
    let t = await filled();
    t = await run(t, 3);
    expect(t.step).toBe("pocket");
    expect(world.submitted).toBe(0);
  });

  it("spends to a person in USDT, then to Zcash, each from the private account", async () => {
    let t = await filled();
    await addPocketSpend({ vault }, t.id, {
      kind: "person",
      to: A,
      amount: 3n * E17,
      token: "USDT",
    });
    await expect(
      addPocketSpend({ vault }, t.id, { kind: "zcash", to: ua.full, amount: 200_000n }),
    ).rejects.toThrow(/last spend/);
    t = await run(await reload(t));
    expect(world.quotes.at(-1)).toMatchObject({
      swapType: "EXACT_OUTPUT",
      destinationAsset: ONE_CLICK_ASSETS.usdtBsc,
      recipient: A,
    });
    world.status.set(t.facts.group?.[0]?.depositAddress ?? "", "SUCCESS");
    t = await run(t);
    expect(t.facts.group?.[0]?.status).toBe("paid");

    await saveTransfer(vault, t);
    await addPocketSpend({ vault }, t.id, { kind: "zcash", to: ua.full, amount: 200_000n });
    t = await run(await reload(t));
    expect(world.quotes.at(-1)).toMatchObject({
      swapType: "EXACT_INPUT",
      destinationAsset: ONE_CLICK_ASSETS.zec,
      amount: "200000",
      recipientType: "DESTINATION_CHAIN",
    });
    expect(t.facts.group?.[1]).toMatchObject({ token: "ZEC", status: "sent" });
    // A refund is quoted again as ZEC, not as BNB.
    world.status.set(t.facts.group?.[1]?.depositAddress ?? "", "REFUNDED");
    t = await run(await run(t));
    expect(world.quotes.at(-1)).toMatchObject({ destinationAsset: ONE_CLICK_ASSETS.zec });
    expect(t.step).toBe("pocket");
  });

  it("sends no Zcash spend that would deliver far less than it spends", async () => {
    let t = await filled();
    await addPocketSpend({ vault }, t.id, { kind: "zcash", to: ua.full, amount: 200_000n });
    world.minOutBps = 3_000n; // far below the amount less 1Click's fee
    t = await run(await reload(t));
    expect(t.facts.group?.[0]?.status).toBe("pending");
    expect(world.submitted).toBe(0);
    world.minOutBps = 9_900n;
    t = await run(t);
    expect(t.facts.group?.[0]?.status).toBe("sent");
  });

  it("keeps what a spend to a person cost when it was added", async () => {
    const t = await filled();
    const { pocket } = await addPocketSpend({ vault }, t.id, {
      kind: "person",
      to: A,
      amount: E17,
      token: "BNB",
    });
    expect(pocket.facts.group?.[0]?.quotedIn).toBe("500000");
  });

  it("spends into the pool by paying the user's own new pay link", async () => {
    const t = await filled();
    const { pocket: after, link: made } = await addPocketSpend({ vault }, t.id, {
      kind: "pool",
      depositWei: 2n * 10n ** 16n,
    });
    expect(made?.facts.pocketOf).toBe(t.id);
    const spend = after.facts.group?.[0];
    expect(spend).toMatchObject({
      pool: true,
      invoice: true,
      token: "BNB",
      amount: "20225000000000000",
    });
    const link = (await (await import("../transfers")).loadTransfers(vault)).find(
      (x) => x.direction === "in" && x.facts.payLink,
    );
    expect(link?.facts.oneTimeBscAddress).toBe(spend?.to);
    expect(link?.step).toBe("requested");
    await run(after);
    expect(world.quotes.at(-1)).toMatchObject({
      destinationAsset: ONE_CLICK_ASSETS.bnb,
      amount: "20225000000000000",
      recipient: spend?.to,
    });
  });

  it("empties while a spend waits for the rate: the waiting spend is cancelled", async () => {
    let t = await filled();
    await addPocketSpend({ vault }, t.id, { kind: "person", to: A, amount: E17, token: "BNB" });
    world.perPayout = 2_000_000n; // costs more than the Pocket holds
    t = await run(await reload(t));
    expect(t.facts.group?.[0]?.status).toBe("pending");
    expect(world.submitted).toBe(0);
    t = await closePocket({ vault }, t.id);
    expect(t.facts.group?.[0]).toMatchObject({ status: "skipped", cancelled: true });
    t = await run(t);
    expect(world.quotes.at(-1)).toMatchObject({ destinationAsset: ONE_CLICK_ASSETS.zec });
    expect(t.facts.groupRest?.status).toBe("sent");
  });

  it("cancels the pay link of a pool spend that is cancelled", async () => {
    const t = await filled();
    const { link } = await addPocketSpend({ vault }, t.id, {
      kind: "pool",
      depositWei: 2n * 10n ** 16n,
    });
    await cancelPayment({ vault }, t.id, 0);
    const after = await loadTransfer(vault, link?.id ?? "");
    expect(after?.step).toBe("cancelled");
  });

  it("leaves a pool spend's link that was paid in the meantime to finish", async () => {
    const t = await filled();
    const { link } = await addPocketSpend({ vault }, t.id, {
      kind: "pool",
      depositWei: 2n * 10n ** 16n,
    });
    // The BNB landed on the link's address before the cancel reached it.
    world.linkStates.set(link?.facts.oneTimeBscAddress ?? "", "paid");
    await cancelPayment({ vault }, t.id, 0);
    const after = await loadTransfer(vault, link?.id ?? "");
    expect(after?.step).toBe("requested");
  });

  it("refunds a Pocket's fill into its account and sends it back to the shielded address", async () => {
    const t0 = await startPocket({ vault }, { amountZec: 1_000_000n, zcash });
    const key = await loadOneTimeKey(vault, t0.id);
    expect(world.quotes.at(-1)).toMatchObject({
      refundTo: confidentialAccountId(key?.address as Address),
      refundType: "CONFIDENTIAL_INTENTS",
    });
    world.status.set(t0.facts.oneClickDepositAddress ?? "", "PROCESSING");
    let t = await run(t0);
    world.status.set(t0.facts.oneClickDepositAddress ?? "", "REFUNDED");
    t = await run(t);
    expect(t.step).toBe("pocket");
    expect(t.facts.pocketClosing).toBe(true);
    world.held = 990_000n;
    t = await run(t);
    expect(world.quotes.at(-1)).toMatchObject({
      destinationAsset: ONE_CLICK_ASSETS.zec,
      amount: "990000",
    });
    expect(t.facts.groupRest?.status).toBe("sent");
  });

  it("accepts a Pocket spend's higher price only while it waits on it", async () => {
    let t = await filled();
    await addPocketSpend({ vault }, t.id, { kind: "person", to: A, amount: E17, token: "BNB" });
    world.perPayout = 600_000n;
    t = await run(await reload(t));
    expect(t.facts.groupCostNow).toEqual({ index: 0, amountIn: "600000" });
    // Cancelling it drops the price it waited on.
    t = await cancelPayment({ vault }, t.id, 0);
    expect(t.facts.groupCostNow).toBeUndefined();
    await expect(acceptHigherPrice({ vault }, t.id, 0, "600000")).rejects.toThrow(/price changed/);
  });

  it("empties what is left back to the shielded address, then ends", async () => {
    let t = await filled();
    await closePocket({ vault }, t.id);
    await expect(
      addPocketSpend({ vault }, t.id, { kind: "zcash", to: ua.full, amount: 200_000n }),
    ).rejects.toThrow(/being emptied/);
    t = await run(await reload(t));
    expect(world.quotes.at(-1)).toMatchObject({
      amount: "1000000",
      destinationAsset: ONE_CLICK_ASSETS.zec,
    });
    world.status.set(t.facts.groupRest?.depositAddress ?? "", "SUCCESS");
    t = await run(t);
    expect(t.step).toBe("paid");
  });
});
