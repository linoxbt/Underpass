/**
 * Every public transaction behind Underpass's results, numbered, grouped by run, newest run first.
 * Written from the records in evidence/chain/; each one is checked by `pnpm verify`.
 * Zcash recipients are shielded and never listed.
 */
export type Chain = "bnb" | "zec" | "near";

export type TrailTx = {
  n: number;
  chain: Chain;
  hash: string;
  label: string;
  /** ISO time from the record, when it has one. */
  at: string | null;
  about: string;
  proves: string;
  record: string;
};

export type TrailRun = { title: string; txs: TrailTx[] };

export const TRAIL: TrailRun[] = [
  {
    title: "Dec 23 · NoirWallet → Pocket → three people → back to Zcash",
    txs: [
      {
        n: 1,
        chain: "zec",
        hash: "83552a71cf7827821bee605420fd98addded532c700db65a2f4e0d76997e4782",
        label: "NoirWallet shields the test ZEC",
        at: "2026-12-23T18:51:27Z",
        about:
          "NoirWallet's Shield button moves the test wallet's public ZEC into the shielded pool.",
        proves:
          "The ZEC that paid both Underpass runs was shielded first, so the payments below spend from the shielded pool.",
        record: "evidence/chain/browser-2026-12-23/1-shield.json",
      },
      {
        n: 2,
        chain: "zec",
        hash: "143ef9444e042c359d12637469abd510e8adc07f95971c6255e255960713a8b0",
        label: "0.015 ZEC into a Pocket",
        at: "2026-12-23T18:58:40Z",
        about:
          "Underpass fills a Pocket: one NoirWallet approval in the browser pays 0.015 ZEC from the shielded pool to 1Click's deposit address, and 1Click credits it to a private account on NEAR's private shard.",
        proves:
          "The payment has no transparent input, so no explorer shows who paid; 1Click reports SUCCESS for this Zcash transaction.",
        record: "evidence/chain/browser-2026-12-23/2-pocket.json",
      },
      {
        n: 3,
        chain: "near",
        hash: "4hXXvJaJ4V2Q9DsT6YFRppCp99xok9eQbhMQseGmSu2y",
        label: "Pocket swap on NEAR",
        at: "2026-12-23T18:58:40Z",
        about: "1Click's swap of the Pocket's ZEC into a private account on NEAR's private shard.",
        proves:
          "NearBlocks shows the transaction succeeded. The amounts inside a confidential intent are not public.",
        record: "evidence/chain/browser-2026-12-23/2-pocket.json",
      },
      {
        n: 4,
        chain: "near",
        hash: "5KQ18guJpteY8jKnAhrENhzGRfwDBwdoCXk42fJybgpM",
        label: "Pocket swap on NEAR",
        at: "2026-12-23T18:58:40Z",
        about: "1Click's swap of the Pocket's ZEC into a private account on NEAR's private shard.",
        proves:
          "NearBlocks shows the transaction succeeded. The amounts inside a confidential intent are not public.",
        record: "evidence/chain/browser-2026-12-23/2-pocket.json",
      },
      {
        n: 5,
        chain: "bnb",
        hash: "0x146ca686bf20354217d6110d23d7286f109ee1d2f82dae5db0ebb0a757d383ae",
        label: "1.00 USDT to a person",
        at: "2026-12-23T20:01:21Z",
        about:
          "NEAR Intents' contract on BNB Chain pays one of three people an exact USDT amount, spent from the Pocket.",
        proves:
          "The transfer log moves exactly 1.00 USDT to the payee. Nothing on BNB Chain names the Zcash wallet that paid.",
        record: "evidence/chain/pay-people/payouts.json",
      },
      {
        n: 6,
        chain: "bnb",
        hash: "0xd38e34089c2bfbc4d122e3c4c3c316f40ed4b2c47c2f625de808d947f93d6f07",
        label: "2.00 USDT to a person",
        at: "2026-12-23T20:05:39Z",
        about:
          "NEAR Intents' contract on BNB Chain pays one of three people an exact USDT amount, spent from the Pocket.",
        proves:
          "The transfer log moves exactly 2.00 USDT to the payee. Nothing on BNB Chain names the Zcash wallet that paid.",
        record: "evidence/chain/pay-people/payouts.json",
      },
      {
        n: 7,
        chain: "bnb",
        hash: "0x6145b4ff12d89bf20b276838a894c364c1c3ce013226b8c66c3f293384fdd7b7",
        label: "3.00 USDT to a person",
        at: "2026-12-23T20:09:06Z",
        about:
          "NEAR Intents' contract on BNB Chain pays one of three people an exact USDT amount, spent from the Pocket.",
        proves:
          "The transfer log moves exactly 3.00 USDT to the payee. Nothing on BNB Chain names the Zcash wallet that paid.",
        record: "evidence/chain/pay-people/payouts.json",
      },
      {
        n: 8,
        chain: "zec",
        hash: "e82ebb5ae2d4e62e365e2322d285689e8430a6283fb8f404530e778d08867399",
        label: "0.00596277 ZEC back to Zcash",
        at: "2026-12-23T21:02:15Z",
        about:
          "Underpass empties a Pocket after it held ZEC for 2 hours on NEAR's private shard: pressing Empty to Zcash in the browser sends what is left back to the shielded address it was filled from, through its own 1Click swap.",
        proves:
          "1Click reports SUCCESS for the return swap, took 0.00660277 ZEC from the Pocket and delivered 0.00596277 ZEC in this Zcash transaction. The Pocket was filled at 18:58:40 UTC and the return was mined at 21:02:15 UTC, 2 h 3 min later.",
        record: "evidence/chain/browser-2026-12-23/5-pocket-empty.json",
      },
    ],
  },
  {
    title: "Dec 23 · shielded ZEC → 0.02 BNB, held on NEAR",
    txs: [
      {
        n: 9,
        chain: "zec",
        hash: "fea6c23e5687e9f21de049cc750d5bbb5904ba5caadee1d22dcd26cac6cd7cce",
        label: "0.0133 ZEC paid, held on NEAR",
        at: "2026-12-23T19:04:17Z",
        about:
          "Underpass bridges in with the private-shard hold on: one NoirWallet approval pays 0.01329954 ZEC from the shielded pool to 1Click; the ZEC is held on NEAR's private shard and released later as 0.02 BNB into Privacy Pools.",
        proves:
          "The payment has no transparent input; 1Click reports SUCCESS for this Zcash transaction into the private shard.",
        record: "evidence/chain/browser-2026-12-23/3-hold-in.json",
      },
      {
        n: 10,
        chain: "near",
        hash: "8bm9eXHnVx9NxDh1VyoXF3pAdCpHwy5eTmuE76397XwH",
        label: "Hold on NEAR's private shard",
        at: "2026-12-23T19:04:17Z",
        about:
          "1Click's swap into a private account on NEAR's private shard, where the ZEC waits a random 2–12 hours before it pays 0.02 BNB into the pool.",
        proves:
          "NearBlocks shows the transaction succeeded. The amounts inside a confidential intent are not public.",
        record: "evidence/chain/browser-2026-12-23/3-hold-in.json",
      },
      {
        n: 11,
        chain: "near",
        hash: "rMEoEctVjjR52c5wbhPrBzCLsLiarvEYMp6E3bzHtNv",
        label: "Hold on NEAR's private shard",
        at: "2026-12-23T19:04:17Z",
        about:
          "1Click's swap into a private account on NEAR's private shard, where the ZEC waits a random 2–12 hours before it pays 0.02 BNB into the pool.",
        proves:
          "NearBlocks shows the transaction succeeded. The amounts inside a confidential intent are not public.",
        record: "evidence/chain/browser-2026-12-23/3-hold-in.json",
      },
    ],
  },
  {
    title: "Dec 23 · 0.02 BNB → shielded ZEC, waiting",
    txs: [
      {
        n: 12,
        chain: "bnb",
        hash: "0x90827af35662752b7cb4938aeac9a15b62322d5226dc0f00b44ccc6bb6f95a87",
        label: "0.02 BNB into Privacy Pools",
        at: "2026-12-23T18:32:40Z",
        about:
          "Underpass bridges out: the browser presses Bridge to Zcash, the app proves and deposits 0.02 BNB into Privacy Pools v2 from the test wallet.",
        proves:
          "A real mainnet deposit to the official Privacy Pools v2 Entrypoint, made by the live app in a browser.",
        record: "evidence/chain/browser-2026-12-23/4-bridge-out-deposit.json",
      },
    ],
  },
  {
    title: "Dec 22 · baseline: the same swap without the pool",
    txs: [
      {
        n: 13,
        chain: "bnb",
        hash: "0x3722a919a79f72c2f4231e5ccd94dbdef07d366b53f3b7360fb41adfe553e276",
        label: "One wallet pays 1Click directly",
        at: "2026-12-22T08:36:53Z",
        about:
          "0.01497665 BNB sent from one wallet straight to a 1Click deposit address (the Dec 22 confidential-intents run, which skips the pool).",
        proves:
          "Without the pool, the wallet holding the money signs the transaction that pays the swap: exactly 1 sender to pick from.",
        record: "evidence/chain/bsc-direct-swap.json",
      },
      {
        n: 14,
        chain: "near",
        hash: "8g3VXeGp3RR3nVF2QzQ5RvvxTkATivdNrhrvX7zePqQK",
        label: "The BNB arrives on NEAR through the Omni bridge",
        at: null,
        about:
          "The same run's NEAR side: the swap into a Confidential Intents account on NEAR's private shard, then a signed release.",
        proves:
          "NearBlocks shows the transaction succeeded, with the signer, receiver and method recorded.",
        record: "evidence/chain/near-private-shard.json",
      },
      {
        n: 15,
        chain: "near",
        hash: "FXsJw1bjSmwYs8YLNAqgQthakesbCQfzPvdpyugAxpiw",
        label: "The swap settles into the Confidential Intents account",
        at: null,
        about:
          "The same run's NEAR side: the swap into a Confidential Intents account on NEAR's private shard, then a signed release.",
        proves:
          "NearBlocks shows the transaction succeeded, with the signer, receiver and method recorded.",
        record: "evidence/chain/near-private-shard.json",
      },
      {
        n: 16,
        chain: "near",
        hash: "7okiX5yPTRH2ck5Rec5HaFW6mt6vBn517MV3d59Y6iFz",
        label: "The signed release",
        at: null,
        about:
          "The same run's NEAR side: the swap into a Confidential Intents account on NEAR's private shard, then a signed release.",
        proves:
          "NearBlocks shows the transaction succeeded, with the signer, receiver and method recorded.",
        record: "evidence/chain/near-private-shard.json",
      },
      {
        n: 17,
        chain: "near",
        hash: "HGu9oYqzxu8UiYTTwoLzt3LzgjuAk1t4FJdg2oMWEN7a",
        label: "The release settles toward the Zcash withdrawal",
        at: null,
        about:
          "The same run's NEAR side: the swap into a Confidential Intents account on NEAR's private shard, then a signed release.",
        proves:
          "NearBlocks shows the transaction succeeded, with the signer, receiver and method recorded.",
        record: "evidence/chain/near-private-shard.json",
      },
      {
        n: 18,
        chain: "zec",
        hash: "808acd4ee0998d45bc4f22b2ce281936e67c3cfae55c27e0a2056e0546e06d68",
        label: "0.01028171 ZEC, shielded",
        at: "2026-12-22T08:38:50Z",
        about:
          "The Dec 22 run's payout: 0.01028171 ZEC to a shielded Zcash address, as 1Click reports it delivered.",
        proves:
          "Rechecked on Blockchair: the transaction is in block 3703049 and moved 0.01040171 ZEC from 1Click's transparent address into the shielded pool. 1Click's status for the release reports 0.01028171 ZEC delivered (amountOut) and names this transaction. The 0.00012 ZEC difference is inside the shielded part, so no explorer shows it; the same 12,000-zatoshi gap appears on the Dec 18 bridge's payout. Who received it is shielded, so no explorer shows the recipient.",
        record: "evidence/chain/zcash-shielded-payout.json",
      },
    ],
  },
  {
    title: "Dec 22 · test deposit, waiting",
    txs: [
      {
        n: 19,
        chain: "bnb",
        hash: "0xbec85837c5ff06f4525b6e53ca98db7df14cc74a413b0ad6c0c7aaced43d4334",
        label: "0.02 BNB into Privacy Pools",
        at: "2026-12-22T09:28:32Z",
        about:
          "The Underpass live app deposits 0.02 BNB into Privacy Pools v2 on BNB Chain mainnet, from a throwaway test wallet.",
        proves:
          "The pool deposit is a real mainnet transaction to the official Privacy Pools v2 Entrypoint, and the pool already held 116 earlier BNB deposits when it landed.",
        record: "evidence/chain/bsc-pool-deposit.json",
      },
    ],
  },
  {
    title: "Dec 18–22 · 0.02 BNB → 0.01415297 shielded ZEC, the owner's own",
    txs: [
      {
        n: 20,
        chain: "bnb",
        hash: "0x1ecccc99425616b85eb2e58d30971480466c515eb0c6eb7bd4938541943c4167",
        label: "0.02 BNB into Privacy Pools",
        at: "2026-12-18T15:59:43Z",
        about:
          "Step 1 of a real bridge out made in the Underpass app: 0.02 BNB deposited into Privacy Pools v2 from the project owner's own wallet.",
        proves:
          "The money starts at a known public wallet. Everything after this step has to be checked for a public link back to it.",
        record: "evidence/chain/bridge-out/1-deposit.json",
      },
      {
        n: 21,
        chain: "bnb",
        hash: "0x7d933903f458d7a06fa86aa49fec210bf98fa5b884f6b99eeeadf06ff24120f7",
        label: "Relayed withdrawal to a one-time address",
        at: "2026-12-22T15:25:57Z",
        about:
          "Step 2: the relayer withdraws the note from the pool to a fresh one-time address, after the anonymity gate opened.",
        proves:
          "The withdrawal is sent by the relayer, not by the deposit wallet, and pays an address with no earlier history. 7 other BNB deposits entered the pool between step 1 and this one.",
        record: "evidence/chain/bridge-out/2-withdrawal.json",
      },
      {
        n: 22,
        chain: "bnb",
        hash: "0x4b03f18e1cdaec8bd43ad30aefdde7209f3dc8e9063c769cd2508efda0dfb29c",
        label: "One-time address pays 1Click",
        at: "2026-12-22T15:26:02Z",
        about:
          "Step 3: the one-time address forwards the BNB to the NEAR Intents (1Click) deposit address of a confidential BNB→ZEC quote.",
        proves:
          "The only spend from the one-time address goes straight into the confidential swap, five seconds after the withdrawal.",
        record: "evidence/chain/bridge-out/3-forward.json",
      },
      {
        n: 23,
        chain: "near",
        hash: "4z4GYA4atQsViNv1EFwurmZcyWcNgHFSwQkMngGBY3eF",
        label: "BNB arrives on NEAR through the Omni bridge",
        at: null,
        about:
          "Step 4: the swap on NEAR, as 1Click reported it (nearTxHashes), each checked on NearBlocks.",
        proves:
          "The BNB arrived on NEAR through the Omni bridge and the swap ran as intents on intents.near.",
        record: "evidence/chain/bridge-out/4-near.json",
      },
      {
        n: 24,
        chain: "near",
        hash: "u8uzUNv1uk8YKkaFzLYvkQStXPRtQcw2sh5S3nkBxgK",
        label: "Swap intent",
        at: null,
        about:
          "Step 4: the swap on NEAR, as 1Click reported it (nearTxHashes), each checked on NearBlocks.",
        proves:
          "The BNB arrived on NEAR through the Omni bridge and the swap ran as intents on intents.near.",
        record: "evidence/chain/bridge-out/4-near.json",
      },
      {
        n: 25,
        chain: "near",
        hash: "5f4py3HsT5dqbK4qrTTCFfaD2yNj3c8zao5GtPEVT3ZP",
        label: "Swap intent",
        at: null,
        about:
          "Step 4: the swap on NEAR, as 1Click reported it (nearTxHashes), each checked on NearBlocks.",
        proves:
          "The BNB arrived on NEAR through the Omni bridge and the swap ran as intents on intents.near.",
        record: "evidence/chain/bridge-out/4-near.json",
      },
      {
        n: 26,
        chain: "near",
        hash: "J6s1gRF2d842tZMZpFpPo5H4TK6exreJJbYbChSxkk6h",
        label: "ZEC withdrawal intent",
        at: null,
        about:
          "Step 4: the swap on NEAR, as 1Click reported it (nearTxHashes), each checked on NearBlocks.",
        proves:
          "The BNB arrived on NEAR through the Omni bridge and the swap ran as intents on intents.near.",
        record: "evidence/chain/bridge-out/4-near.json",
      },
      {
        n: 27,
        chain: "zec",
        hash: "53ee577edf2fa915d4fbfb41775ada67549f0770a33c9f0792bf65638d8ac644",
        label: "0.01415297 ZEC, shielded",
        at: "2026-12-22T15:28:59Z",
        about: "Step 5: the ZEC payout to the owner's shielded Zcash address.",
        proves:
          "The payout is a Zcash mainnet transaction into the shielded pool. No explorer shows the recipient.",
        record: "evidence/chain/bridge-out/5-zcash.json",
      },
    ],
  },
];

export const TRAIL_TXS: TrailTx[] = TRAIL.flatMap((r) => r.txs);
