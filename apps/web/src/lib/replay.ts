/**
 * The Dec 23 payment, as recorded in evidence/chain/pay-people/payouts.json: one shielded
 * Zcash payment, then three people paid on BNB Chain. The replay page shows it and lets a
 * visitor look for the payer. Nothing here signs or sends anything.
 */
const RPC = "https://bsc-dataseed.bnbchain.org";

export const FILL = {
  txid: "143ef9444e042c359d12637469abd510e8adc07f95971c6255e255960713a8b0",
  time: "2026-12-23T18:58:40Z",
  zec: "0.015",
} as const;

/**
 * The shielding of the test ZEC, from evidence/chain/browser-2026-12-23/1-shield.json: it left a
 * transparent address shortly before the payment above, so its timing points back at that
 * address. Only the txid and time are kept here; the address stays in the evidence file.
 */
export const SHIELD = {
  txid: "83552a71cf7827821bee605420fd98addded532c700db65a2f4e0d76997e4782",
  time: "2026-12-23T18:51:27Z",
} as const;

/** Whole minutes from the shielding to the payment. */
export const SHIELD_MINUTES = Math.round(
  (Date.parse(FILL.time) - Date.parse(SHIELD.time)) / 60_000,
);

export const PAID_BY = "0x073c8a225c8cf9d3f9157f5c1a1dbe02407f5720";
export const RELAYER = "0xae6118f695e078da03d7c59ad84a6a810d37b707";
/** The throwaway BNB Chain test wallet that was signed in to Underpass during the run. */
export const SIGNED_IN = "0x761bc7ad577f38b14d77a3c64927330364ca117c";

export const PAYOUTS = [
  {
    hash: "0x146ca686bf20354217d6110d23d7286f109ee1d2f82dae5db0ebb0a757d383ae",
    time: "2026-12-23T20:01:21Z",
    to: "0xe6026fab49486a38811aa222060b1fb34bb17263",
    usdt: "1.00",
  },
  {
    hash: "0xd38e34089c2bfbc4d122e3c4c3c316f40ed4b2c47c2f625de808d947f93d6f07",
    time: "2026-12-23T20:05:39Z",
    to: "0x72d8693a95c63b26218c6cd18a79289459896cda",
    usdt: "2.00",
  },
  {
    hash: "0x6145b4ff12d89bf20b276838a894c364c1c3ce013226b8c66c3f293384fdd7b7",
    time: "2026-12-23T20:09:06Z",
    to: "0xb3368b8820a7b0a88a98a67076fd9ee21139b7cc",
    usdt: "3.00",
  },
] as const;

/** Minutes the ZEC waited on NEAR's private shard before the first payout. */
export const WAIT_MINUTES = Math.floor(
  (Date.parse(PAYOUTS[0].time) - Date.parse(FILL.time)) / 60_000,
);
/** Minutes between the first and the last payout, rounded up. */
export const SPAN_MINUTES = Math.ceil(
  (Date.parse(PAYOUTS[2].time) - Date.parse(PAYOUTS[0].time)) / 60_000,
);

type Log = { address: string; topics: string[]; data: string };
export type Receipt = { from: string; to: string | null; logs: Log[] };

/** The three payouts' receipts, read from BNB Chain. The visitor's guess is never sent. */
export async function readPayouts(fetcher: typeof fetch = fetch): Promise<Receipt[]> {
  return Promise.all(
    PAYOUTS.map(async ({ hash }) => {
      const r = await fetcher(RPC, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "eth_getTransactionReceipt",
          params: [hash],
        }),
      });
      if (!r.ok)
        throw new Error(
          `BNB Chain's public node answered ${String(r.status)}. Try again in a minute.`,
        );
      const { result } = (await r.json()) as { result?: Receipt | null };
      if (!result) throw new Error("BNB Chain's public node didn't return the payouts. Try again.");
      return result;
    }),
  );
}

export type Verdict =
  { found: 0 } | { found: number; role: "contract" | "relayer" | "payee" | "other" };

/** How many payouts name this address in any field: sender, contract, event or event data. */
export function judgeGuess(address: string, receipts: readonly Receipt[]): Verdict {
  const a = address.toLowerCase();
  const bare = a.slice(2);
  const found = receipts.filter(
    (r) =>
      r.from.toLowerCase() === a ||
      r.to?.toLowerCase() === a ||
      r.logs.some(
        (l) =>
          l.address.toLowerCase() === a ||
          l.topics.some((t) => t.toLowerCase().includes(bare)) ||
          l.data.toLowerCase().includes(bare),
      ),
  ).length;
  if (!found) return { found: 0 };
  const role =
    a === PAID_BY
      ? "contract"
      : a === RELAYER
        ? "relayer"
        : PAYOUTS.some((p) => p.to === a)
          ? "payee"
          : "other";
  return { found, role };
}

export const isAddress = (s: string) => /^0x[0-9a-fA-F]{40}$/.test(s);

/** Transparent inputs of the Zcash payment: what an explorer would name as the payer. */
export async function readZcashInputs(fetcher: typeof fetch = fetch): Promise<number> {
  const r = await fetcher(`https://api.blockchair.com/zcash/dashboards/transaction/${FILL.txid}`);
  if (!r.ok)
    throw new Error(`Blockchair answered ${String(r.status)}. Open the explorer link instead.`);
  const j = (await r.json()) as {
    data?: Record<string, { transaction?: { input_count?: number } }> | null;
  };
  const n = j.data?.[FILL.txid]?.transaction?.input_count;
  if (typeof n !== "number")
    throw new Error("Blockchair didn't return the payment. Open the explorer link instead.");
  return n;
}
