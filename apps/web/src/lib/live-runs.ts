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
    title: "Pocket · 0.015 ZEC",
    at: "Dec 23, 18:58 UTC",
    stage: "Held on NEAR's private shard; three USDT payments to come",
    note: "Paid from the shielded pool: the Zcash transaction has no transparent input.",
    links: [
      {
        label: "Zcash",
        href: zecTx("143ef9444e042c359d12637469abd510e8adc07f95971c6255e255960713a8b0"),
      },
      { label: "NEAR", href: `${NEAR}4hXXvJaJ4V2Q9DsT6YFRppCp99xok9eQbhMQseGmSu2y` },
      { label: "Record", href: `${REPO}evidence/chain/browser-2026-12-23/2-pocket.json` },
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
    stage: "In the pool, waiting for the ASP review",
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
