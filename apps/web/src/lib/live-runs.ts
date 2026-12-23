import { bscTx, zecTx } from "@/lib/format";

/**
 * Funded runs pressed in a browser on the live site, as recorded in
 * evidence/runs/2026-12-23T19-08Z-browser-noirwallet-PASS.json. Every ZEC payment is one
 * NoirWallet approval; the wallets are throwaway test wallets.
 */
export type LiveRun = {
  title: string;
  at: string;
  stage: string;
  note: string;
  links: { label: string; href: string }[];
};

const NEAR = "https://nearblocks.io/txns/";
const REPO = "https://github.com/linoxbt/Underpass/blob/main/";

export const LIVE_RUNS: LiveRun[] = [
  {
    title: "Pocket · 0.015 ZEC → three people, then back to Zcash",
    at: "Dec 23, 18:58–21:02 UTC",
    stage:
      "Held on NEAR's private shard, paid 1, 2 and 3 USDT on BNB Chain, then after 2 h sent the rest back to shielded Zcash",
    note: "Paid from the shielded pool: the Zcash transaction has no transparent input.",
    links: [
      {
        label: "Zcash",
        href: zecTx("143ef9444e042c359d12637469abd510e8adc07f95971c6255e255960713a8b0"),
      },
      {
        label: "1 USDT",
        href: bscTx("0x146ca686bf20354217d6110d23d7286f109ee1d2f82dae5db0ebb0a757d383ae"),
      },
      {
        label: "2 USDT",
        href: bscTx("0xd38e34089c2bfbc4d122e3c4c3c316f40ed4b2c47c2f625de808d947f93d6f07"),
      },
      {
        label: "3 USDT",
        href: bscTx("0x6145b4ff12d89bf20b276838a894c364c1c3ce013226b8c66c3f293384fdd7b7"),
      },
      {
        label: "Back to Zcash",
        href: zecTx("e82ebb5ae2d4e62e365e2322d285689e8430a6283fb8f404530e778d08867399"),
      },
      { label: "Record", href: `${REPO}evidence/chain/pay-people/payouts.json` },
    ],
  },
  {
    title: "ZEC → 0.02 BNB, held",
    at: "Dec 23, 19:04 UTC",
    stage: "Held on NEAR's private shard; released into the pool later",
    note: "Paid from the shielded pool: the Zcash transaction has no transparent input.",
    links: [
      {
        label: "Zcash",
        href: zecTx("fea6c23e5687e9f21de049cc750d5bbb5904ba5caadee1d22dcd26cac6cd7cce"),
      },
      { label: "NEAR", href: `${NEAR}8bm9eXHnVx9NxDh1VyoXF3pAdCpHwy5eTmuE76397XwH` },
      { label: "Record", href: `${REPO}evidence/chain/browser-2026-12-23/3-hold-in.json` },
    ],
  },
  {
    title: "0.02 BNB → ZEC",
    at: "Dec 23, 18:32 UTC",
    stage: "In the pool, waiting for the pool check",
    note: "Its payout will be traceable here once it lands.",
    links: [
      {
        label: "BscScan",
        href: bscTx("0x90827af35662752b7cb4938aeac9a15b62322d5226dc0f00b44ccc6bb6f95a87"),
      },
      {
        label: "Record",
        href: `${REPO}evidence/chain/browser-2026-12-23/4-bridge-out-deposit.json`,
      },
    ],
  },
];
