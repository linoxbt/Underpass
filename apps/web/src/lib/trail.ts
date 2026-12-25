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
  /** Plain facts from the record, as label and value. */
  facts: [string, string][];
  /** What anyone watching the chains can read from this transaction. */
  sees: string[];
  /** What it does not reveal. */
  hidden: string[];
  /** NEAR only: the signer, which the NEAR RPC needs to find the transaction. */
  signer?: string;
};

export type TrailRun = { title: string; txs: TrailTx[] };

export const TRAIL: TrailRun[] = [
  {
    title: "Dec 25 · Pocket",
    txs: [
      {
        n: 40,
        chain: "zec",
        hash: "500f6da5bae329ff92816b9470f8e7ffa3b9950c41cd5468ae7fdec5ae3207fa",
        label: "Fill",
        at: "2026-12-25T20:23:25Z",
        about: "NoirWallet puts 0.014 ZEC in a Pocket on NEAR's private shard, with one approval.",
        proves:
          "Blockchair shows 0.014 ZEC paid to 1Click's one-time deposit address with 0 transparent inputs.",
        record: "evidence/chain/browser-2026-12-25/9-pocket-fill.json",
        facts: [
          ["Paid to", "1Click's one-time deposit address t1MScH…C7gKb"],
          ["Amount", "0.014 ZEC"],
          ["Transparent inputs", "0"],
          ["Fee", "0.00003600 ZEC"],
          ["Block", "3715080"],
          ["1Click status", "SUCCESS"],
        ],
        sees: ["A payment out of the shielded pool to 1Click's deposit address, and its amount."],
        hidden: ["Who paid", "That it is held"],
      },
      {
        n: 41,
        chain: "bnb",
        hash: "0xc1d7658cba33ed245a416665085f08a4963330c6076ce9099d86b7fe15a6648a",
        label: "Payout",
        at: "2026-12-25T22:30:18Z",
        about: "NEAR Intents pays 0.020225 BNB from the Pocket to a one-time address.",
        proves:
          "BscScan shows the BNB leaving NEAR Intents' contract for 0x784a…f8b6, 2 h 6 min after the ZEC payment.",
        record: "evidence/chain/browser-2026-12-25/10-pocket-pool-bnb.json",
        facts: [
          ["From", "NEAR Intents' contract 0x073c…5720"],
          ["To", "0x784a…f8b6 (one-time address)"],
          ["Amount", "0.020225 BNB"],
          ["Block", "141488762"],
        ],
        sees: ["NEAR Intents paying a new address, and the amount."],
        hidden: ["The Pocket"],
      },
      {
        n: 42,
        chain: "bnb",
        hash: "0x88bc96f8cb23248fb3dfa0f7092e264a21fdbcacac738038209451158a924ddb",
        label: "Deposit",
        at: "2026-12-25T22:30:55Z",
        about: "The browser deposits 0.02 BNB into Privacy Pools v2, with nothing pressed.",
        proves:
          "BscScan shows a 0.02 BNB deposit to the Privacy Pools v2 Entrypoint from 0x784a…f8b6, 37 seconds after it was paid.",
        record: "evidence/chain/browser-2026-12-25/11-pocket-pool-deposit.json",
        facts: [
          ["From", "0x784a…f8b6 (one-time address)"],
          ["To", "Privacy Pools v2 Entrypoint"],
          ["Amount", "0.02 BNB"],
          ["Block", "141488844"],
        ],
        sees: ["A one-time address depositing 0.02 BNB into the pool right after it was paid."],
        hidden: ["The Pocket", "Which withdrawal spends it"],
      },
    ],
  },
  {
    title: "Dec 25 · Pay link",
    txs: [
      {
        n: 37,
        chain: "zec",
        hash: "35ed367ae57cabc9917bf1b765b5f9e86d9bb04382e593fbbae570081b8bc635",
        label: "Payment",
        at: "2026-12-25T19:35:01Z",
        about:
          "A pay link for 0.02 BNB, opened in a second browser and paid from NoirWallet's shielded balance with one approval.",
        proves:
          "Blockchair shows 0.01190392 ZEC paid to 1Click's one-time deposit address with 0 transparent inputs.",
        record: "evidence/chain/browser-2026-12-25/1-pay-link-zec.json",
        facts: [
          ["Paid to", "1Click's one-time deposit address t1J7to…WGU5"],
          ["Amount", "0.01190392 ZEC"],
          ["Transparent inputs", "0"],
          ["Fee", "0.00003600 ZEC"],
          ["Block", "3714966"],
          ["1Click status", "SUCCESS"],
        ],
        sees: ["A payment out of the shielded pool to 1Click's deposit address, and its amount."],
        hidden: ["Who paid"],
      },
      {
        n: 38,
        chain: "bnb",
        hash: "0x657e7906ed6b37f1db1a7c9c1bfe2a3b402cdfc7d749091bb5c5407a6dc0fc44",
        label: "Payout",
        at: "2026-12-25T19:38:32Z",
        about: "NEAR Intents pays 0.020225 BNB to the link's one-time address.",
        proves:
          "BscScan shows the BNB leaving NEAR Intents' contract for 0x5756…138f, 3 min 31 s after the ZEC payment.",
        record: "evidence/chain/browser-2026-12-25/2-pay-link-bnb.json",
        facts: [
          ["From", "NEAR Intents' contract 0x073c…5720"],
          ["To", "0x5756…138f (one-time address)"],
          ["Amount", "0.020225 BNB"],
          ["Block", "141465863"],
        ],
        sees: ["NEAR Intents paying a new address, and the amount."],
        hidden: ["Who paid"],
      },
      {
        n: 39,
        chain: "bnb",
        hash: "0xa3e10ba74b5870c5cbd3b1b10e7bf85077a873c0ddacd7a393370e38ea6f8d01",
        label: "Deposit",
        at: "2026-12-25T19:39:09Z",
        about:
          "The browser that made the link deposits its 0.02 BNB into Privacy Pools v2, with nothing pressed.",
        proves:
          "BscScan shows a 0.02 BNB deposit to the Privacy Pools v2 Entrypoint from 0x5756…138f, 37 seconds after it was paid.",
        record: "evidence/chain/browser-2026-12-25/3-pay-link-deposit.json",
        facts: [
          ["From", "0x5756…138f (one-time address)"],
          ["To", "Privacy Pools v2 Entrypoint"],
          ["Amount", "0.02 BNB"],
          ["Block", "141465947"],
        ],
        sees: ["A one-time address depositing 0.02 BNB into the pool right after it was paid."],
        hidden: ["Who paid", "Which withdrawal spends it"],
      },
    ],
  },
  {
    title: "Dec 25 · Two pay links",
    txs: [
      {
        n: 32,
        chain: "zec",
        hash: "5d8210c9ef76e59a36c2457fc7f5dce9ecbab519b6c6905d8e555e3d3893244f",
        label: "Payment",
        at: "2026-12-25T20:16:32Z",
        about:
          "Two pay links for 0.02 BNB each, made in two browsers and paid from a third with one NoirWallet approval.",
        proves:
          "Blockchair shows 0.02499376 ZEC paid to 1Click's one-time deposit address with 0 transparent inputs.",
        record: "evidence/chain/browser-2026-12-25/4-invoices-zec.json",
        facts: [
          ["Paid to", "1Click's one-time deposit address t1Sx8p…Pz5H"],
          ["Amount", "0.02499376 ZEC"],
          ["Transparent inputs", "0"],
          ["Fee", "0.00003600 ZEC"],
          ["Block", "3715064"],
          ["1Click status", "SUCCESS"],
        ],
        sees: ["A payment out of the shielded pool to 1Click's deposit address, and its amount."],
        hidden: ["Who paid", "That it pays two people"],
      },
      {
        n: 33,
        chain: "bnb",
        hash: "0x091069f0925bee7698260faab8bcee167e8103bd4dc5530cdb0bbb0d49146e36",
        label: "Payout 1",
        at: "2026-12-25T20:32:23Z",
        about: "NEAR Intents pays 0.020225 BNB to the first link's one-time address.",
        proves:
          "BscScan shows the BNB leaving NEAR Intents' contract for 0x2F8b…9677, 15 min 51 s after the ZEC payment.",
        record: "evidence/chain/browser-2026-12-25/5-invoice-first-bnb.json",
        facts: [
          ["From", "NEAR Intents' contract 0x073c…5720"],
          ["To", "0x2F8b…9677 (one-time address)"],
          ["Amount", "0.020225 BNB"],
          ["Block", "141473044"],
        ],
        sees: ["NEAR Intents paying a new address, and the amount."],
        hidden: ["Who paid"],
      },
      {
        n: 34,
        chain: "bnb",
        hash: "0xe635a88aa1f64897469d2dd7592a39f278c50b52bb6da6488cc99519808f9bdc",
        label: "Deposit 1",
        at: "2026-12-25T20:32:33Z",
        about:
          "The browser that made the first link deposits its 0.02 BNB into Privacy Pools v2, with nothing pressed.",
        proves:
          "BscScan shows a 0.02 BNB deposit to the Privacy Pools v2 Entrypoint from 0x2F8b…9677, 10 seconds after it was paid.",
        record: "evidence/chain/browser-2026-12-25/6-invoice-first-deposit.json",
        facts: [
          ["From", "0x2F8b…9677 (one-time address)"],
          ["To", "Privacy Pools v2 Entrypoint"],
          ["Amount", "0.02 BNB"],
          ["Block", "141473067"],
        ],
        sees: ["A one-time address depositing 0.02 BNB into the pool right after it was paid."],
        hidden: ["Who paid", "Which withdrawal spends it"],
      },
      {
        n: 35,
        chain: "bnb",
        hash: "0xdeca78a1479892b22ef7f853a3530f9f80762530847216519a29d00a1c2c9e67",
        label: "Payout 2",
        at: "2026-12-25T20:57:18Z",
        about:
          "NEAR Intents pays 0.020225 BNB to the second link's one-time address, after a random wait.",
        proves:
          "BscScan shows the BNB leaving NEAR Intents' contract for 0x869C…E149, 24 min 55 s after the first payout.",
        record: "evidence/chain/browser-2026-12-25/7-invoice-second-bnb.json",
        facts: [
          ["From", "NEAR Intents' contract 0x073c…5720"],
          ["To", "0x869C…E149 (one-time address)"],
          ["Amount", "0.020225 BNB"],
          ["Block", "141476365"],
        ],
        sees: ["NEAR Intents paying a new address, and the amount."],
        hidden: ["Who paid"],
      },
      {
        n: 36,
        chain: "bnb",
        hash: "0x53fcf783bf9c2cf59f3042c6939dfb4bc3278e26dc9a3ffcf5f5161c2089bdbb",
        label: "Deposit 2",
        at: "2026-12-25T21:02:20Z",
        about:
          "The browser that made the second link deposits its 0.02 BNB into Privacy Pools v2, with nothing pressed.",
        proves:
          "BscScan shows a 0.02 BNB deposit to the Privacy Pools v2 Entrypoint from 0x869C…E149, 5 min 2 s after it was paid.",
        record: "evidence/chain/browser-2026-12-25/8-invoice-second-deposit.json",
        facts: [
          ["From", "0x869C…E149 (one-time address)"],
          ["To", "Privacy Pools v2 Entrypoint"],
          ["Amount", "0.02 BNB"],
          ["Block", "141477035"],
        ],
        sees: ["A one-time address depositing 0.02 BNB into the pool after it was paid."],
        hidden: ["Who paid", "Which withdrawal spends it"],
      },
    ],
  },
  {
    title: "Dec 23 · Pay",
    txs: [
      {
        n: 1,
        chain: "zec",
        hash: "83552a71cf7827821bee605420fd98addded532c700db65a2f4e0d76997e4782",
        label: "Shield",
        at: "2026-12-23T18:51:27Z",
        about:
          "NoirWallet's Shield button moves the test wallet's public ZEC into the shielded pool.",
        proves:
          "The ZEC that paid both Underpass runs was shielded first, so the payments below spend from the shielded pool.",
        record: "evidence/chain/browser-2026-12-23/1-shield.json",
        facts: [
          ["What", "Shield, pressed in NoirWallet"],
          ["Into the shielded pool", "0.03546400 ZEC"],
          ["Fee", "0.00003600 ZEC"],
          ["Block", "3707953"],
        ],
        sees: ["The test wallet's public t1 address moving its ZEC into the shielded pool."],
        hidden: ["Nothing"],
      },
      {
        n: 2,
        chain: "zec",
        hash: "143ef9444e042c359d12637469abd510e8adc07f95971c6255e255960713a8b0",
        label: "Pocket, 0.015 ZEC",
        at: "2026-12-23T18:58:40Z",
        about:
          "Underpass fills a Pocket: one NoirWallet approval in the browser pays 0.015 ZEC from the shielded pool to 1Click's deposit address, and 1Click credits it to a private account on NEAR's private shard.",
        proves:
          "The payment has no transparent input, so no Zcash explorer shows who paid; 1Click reports SUCCESS for this Zcash transaction.",
        record: "evidence/chain/browser-2026-12-23/2-pocket.json",
        facts: [
          ["Paid to", "1Click's one-time deposit address t1eZ7T…fzHB"],
          ["Amount", "0.015 ZEC"],
          ["Transparent inputs", "0"],
          ["Fee", "0.00003600 ZEC"],
          ["Block", "3707970"],
          ["1Click status", "SUCCESS"],
        ],
        sees: ["A payment out of the shielded pool to 1Click's deposit address, and its amount."],
        hidden: ["Who paid"],
      },
      {
        n: 3,
        chain: "near",
        hash: "4hXXvJaJ4V2Q9DsT6YFRppCp99xok9eQbhMQseGmSu2y",
        label: "Swap",
        at: "2026-12-23T18:58:40Z",
        about: "1Click's swap of the Pocket's ZEC into a private account on NEAR's private shard.",
        proves:
          "NearBlocks shows the transaction succeeded, and what the intent asked for, its Zcash recipient included. The private account's balance is not public.",
        record: "evidence/chain/browser-2026-12-23/2-pocket.json",
        facts: [
          ["Signer", "omni-relayer.bridge.near"],
          ["Receiver", "zcash-connector.bridge.near"],
        ],
        sees: ["The ZEC arriving on NEAR through the Zcash connector, and its amount."],
        hidden: ["Who sent it"],
        signer: "omni-relayer.bridge.near",
      },
      {
        n: 4,
        chain: "near",
        hash: "5KQ18guJpteY8jKnAhrENhzGRfwDBwdoCXk42fJybgpM",
        label: "Swap",
        at: "2026-12-23T18:58:40Z",
        about: "1Click's swap of the Pocket's ZEC into a private account on NEAR's private shard.",
        proves:
          "NearBlocks shows the transaction succeeded, and what the intent asked for, its Zcash recipient included. The private account's balance is not public.",
        record: "evidence/chain/browser-2026-12-23/2-pocket.json",
        facts: [["Contract", "intents.near"]],
        sees: ["A NEAR Intents transaction on intents.near that succeeded."],
        hidden: ["Amounts and account"],
        signer: "intents.near",
      },
      {
        n: 5,
        chain: "bnb",
        hash: "0x146ca686bf20354217d6110d23d7286f109ee1d2f82dae5db0ebb0a757d383ae",
        label: "1.00 USDT paid",
        at: "2026-12-23T20:01:21Z",
        about:
          "NEAR Intents' contract on BNB Chain pays one of three people an exact USDT amount, spent from the Pocket.",
        proves:
          "The transfer log moves exactly 1.00 USDT to the payee. Nothing on BNB Chain names the Zcash wallet that paid.",
        record: "evidence/chain/pay-people/payouts.json",
        facts: [
          ["Paid by", "NEAR Intents on BNB Chain"],
          ["Paid to", "0xe602…7263 (a payee)"],
          ["Amount", "1.00 USDT"],
          ["Block", "141085109"],
        ],
        sees: ["NEAR Intents paying exactly 1.00 USDT to a BNB Chain address."],
        hidden: ["Who paid"],
      },
      {
        n: 6,
        chain: "bnb",
        hash: "0xd38e34089c2bfbc4d122e3c4c3c316f40ed4b2c47c2f625de808d947f93d6f07",
        label: "2.00 USDT paid",
        at: "2026-12-23T20:05:39Z",
        about:
          "NEAR Intents' contract on BNB Chain pays one of three people an exact USDT amount, spent from the Pocket.",
        proves:
          "The transfer log moves exactly 2.00 USDT to the payee. Nothing on BNB Chain names the Zcash wallet that paid.",
        record: "evidence/chain/pay-people/payouts.json",
        facts: [
          ["Paid by", "NEAR Intents on BNB Chain"],
          ["Paid to", "0x72d8…6cda (a payee)"],
          ["Amount", "2.00 USDT"],
          ["Block", "141085682"],
        ],
        sees: ["NEAR Intents paying exactly 2.00 USDT to a BNB Chain address."],
        hidden: ["Who paid"],
      },
      {
        n: 7,
        chain: "bnb",
        hash: "0x6145b4ff12d89bf20b276838a894c364c1c3ce013226b8c66c3f293384fdd7b7",
        label: "3.00 USDT paid",
        at: "2026-12-23T20:09:06Z",
        about:
          "NEAR Intents' contract on BNB Chain pays one of three people an exact USDT amount, spent from the Pocket.",
        proves:
          "The transfer log moves exactly 3.00 USDT to the payee. Nothing on BNB Chain names the Zcash wallet that paid.",
        record: "evidence/chain/pay-people/payouts.json",
        facts: [
          ["Paid by", "NEAR Intents on BNB Chain"],
          ["Paid to", "0xb336…b7cc (a payee)"],
          ["Amount", "3.00 USDT"],
          ["Block", "141086141"],
        ],
        sees: ["NEAR Intents paying exactly 3.00 USDT to a BNB Chain address."],
        hidden: ["Who paid"],
      },
      {
        n: 8,
        chain: "zec",
        hash: "e82ebb5ae2d4e62e365e2322d285689e8430a6283fb8f404530e778d08867399",
        label: "0.00596277 ZEC returned",
        at: "2026-12-23T21:02:15Z",
        about:
          "Underpass empties a Pocket after it held ZEC for 2 hours on NEAR's private shard: pressing Empty to Zcash in the browser sends what is left back to the shielded address it was filled from, through its own 1Click swap.",
        proves:
          "1Click reports SUCCESS for the return swap, took 0.00660277 ZEC from the Pocket and delivered 0.00596277 ZEC in this Zcash transaction. The Pocket was filled at 18:58:40 UTC and the return was mined at 21:02:15 UTC, 2 h 3 min later.",
        record: "evidence/chain/browser-2026-12-23/5-pocket-empty.json",
        facts: [
          ["Paid by", "1Click's address"],
          ["Into the shielded pool", "0.00603277 ZEC"],
          ["1Click delivered", "0.00596277 ZEC"],
          ["Held first", "2 hours on NEAR's private shard"],
          ["Block", "3708260"],
        ],
        sees: ["1Click paying ZEC into the shielded pool."],
        hidden: ["Recipient balance"],
      },
    ],
  },
  {
    title: "Dec 23–24 · Bring back",
    txs: [
      {
        n: 9,
        chain: "zec",
        hash: "fea6c23e5687e9f21de049cc750d5bbb5904ba5caadee1d22dcd26cac6cd7cce",
        label: "Payment, 0.0133 ZEC",
        at: "2026-12-23T19:04:17Z",
        about:
          "Underpass brings it back with the private-shard hold on: one NoirWallet approval pays 0.01329954 ZEC from the shielded pool to 1Click; the ZEC is held on NEAR's private shard and released later as 0.02 BNB into Privacy Pools.",
        proves:
          "The payment has no transparent input; 1Click reports SUCCESS for this Zcash transaction into the private shard.",
        record: "evidence/chain/browser-2026-12-23/3-hold-in.json",
        facts: [
          ["Paid to", "1Click's one-time deposit address t1LaD1…2ULJ"],
          ["Amount", "0.01329954 ZEC"],
          ["Transparent inputs", "0"],
          ["Fee", "0.00003600 ZEC"],
          ["Block", "3707981"],
          ["1Click status", "SUCCESS"],
        ],
        sees: ["A payment out of the shielded pool to 1Click's deposit address, and its amount."],
        hidden: ["Who paid"],
      },
      {
        n: 10,
        chain: "near",
        hash: "8bm9eXHnVx9NxDh1VyoXF3pAdCpHwy5eTmuE76397XwH",
        label: "Hold",
        at: "2026-12-23T19:04:17Z",
        about:
          "1Click's swap into a private account on NEAR's private shard, where the ZEC waits a random 2–12 hours before it pays 0.02 BNB into the pool.",
        proves:
          "NearBlocks shows the transaction succeeded, and what the intent asked for, its Zcash recipient included. The private account's balance is not public.",
        record: "evidence/chain/browser-2026-12-23/3-hold-in.json",
        facts: [
          ["Signer", "omni-relayer.bridge.near"],
          ["Receiver", "zcash-connector.bridge.near"],
        ],
        sees: ["The ZEC arriving on NEAR through the Zcash connector, and its amount."],
        hidden: ["Who sent it"],
        signer: "omni-relayer.bridge.near",
      },
      {
        n: 11,
        chain: "near",
        hash: "rMEoEctVjjR52c5wbhPrBzCLsLiarvEYMp6E3bzHtNv",
        label: "Hold",
        at: "2026-12-23T19:04:17Z",
        about:
          "1Click's swap into a private account on NEAR's private shard, where the ZEC waits a random 2–12 hours before it pays 0.02 BNB into the pool.",
        proves:
          "NearBlocks shows the transaction succeeded, and what the intent asked for, its Zcash recipient included. The private account's balance is not public.",
        record: "evidence/chain/browser-2026-12-23/3-hold-in.json",
        facts: [["Contract", "intents.near"]],
        sees: ["A NEAR Intents transaction on intents.near that succeeded."],
        hidden: ["Amounts and account"],
        signer: "intents.near",
      },
      {
        n: 28,
        chain: "bnb",
        hash: "0x5c07fee0dedcbff2aead3b15a66450e25c8d574599660e9a3e092f0087a9a765",
        label: "Deposit",
        at: "2026-12-24T01:58:27Z",
        about:
          "6 h 54 min after the ZEC payment, the hold ends: the BNB lands at a one-time address the browser made for this transfer, which deposits 0.02 BNB into Privacy Pools v2 as a new private balance.",
        proves:
          "BscScan shows a 0.02 BNB deposit to the Privacy Pools v2 Entrypoint from 0xf46d…f3aa, the address the app's page for this transfer names as its private account.",
        record: "evidence/chain/browser-2026-12-23/6-hold-in-release.json",
        facts: [
          ["From", "0xf46d…f3aa (one-time address)"],
          ["To", "Privacy Pools v2 Entrypoint"],
          ["Amount", "0.02 BNB"],
          ["Block", "141132706"],
        ],
        sees: [
          "A one-time address depositing 0.02 BNB into the pool, 6 h 54 min after the Zcash payment.",
        ],
        hidden: ["Who paid", "Which withdrawal spends it"],
      },
    ],
  },
  {
    title: "Dec 23 · Keep, waiting",
    txs: [
      {
        n: 12,
        chain: "bnb",
        hash: "0x90827af35662752b7cb4938aeac9a15b62322d5226dc0f00b44ccc6bb6f95a87",
        label: "Deposit, 0.02 BNB",
        at: "2026-12-23T18:32:40Z",
        about:
          "Underpass keeps it in Zcash: the browser presses Keep in Zcash, the app proves and deposits 0.02 BNB into Privacy Pools v2 from the test wallet.",
        proves:
          "A real mainnet deposit to the official Privacy Pools v2 Entrypoint, made by the live app in a browser.",
        record: "evidence/chain/browser-2026-12-23/4-bridge-out-deposit.json",
        facts: [
          ["From", "0x761b…117c (throwaway test wallet (not the owner's wallet))"],
          ["To", "Privacy Pools v2 Entrypoint"],
          ["Amount", "0.02 BNB"],
          ["Block", "141073288"],
        ],
        sees: ["This wallet depositing 0.02 BNB into Privacy Pools."],
        hidden: ["Which withdrawal spends it"],
      },
    ],
  },
  {
    title: "Dec 22 · Without the pool",
    txs: [
      {
        n: 13,
        chain: "bnb",
        hash: "0x3722a919a79f72c2f4231e5ccd94dbdef07d366b53f3b7360fb41adfe553e276",
        label: "Swap deposit",
        at: "2026-12-22T08:36:53Z",
        about:
          "0.01497665 BNB sent from one wallet straight to a 1Click deposit address (the Dec 22 confidential-intents run, which skips the pool).",
        proves:
          "Without the pool, the wallet holding the money signs the transaction that pays the swap: exactly 1 sender to pick from.",
        record: "evidence/chain/bsc-direct-swap.json",
        facts: [
          ["From", "0x2755…7d9f (one-time wallet created for the run)"],
          ["To", "1Click deposit address"],
          ["Amount", "0.01497665 BNB"],
          ["Block", "140801980"],
        ],
        sees: [
          "The baseline without the pool: one wallet paying 1Click straight. Anyone can see that wallet paid for the swap.",
        ],
        hidden: ["Nothing"],
      },
      {
        n: 14,
        chain: "near",
        hash: "8g3VXeGp3RR3nVF2QzQ5RvvxTkATivdNrhrvX7zePqQK",
        label: "Arrival on NEAR",
        at: null,
        about:
          "The same run's NEAR side: the swap into a Confidential Intents account on NEAR's private shard, then a signed release.",
        proves:
          "NearBlocks shows the transaction succeeded, with the signer, receiver and method recorded.",
        record: "evidence/chain/near-private-shard.json",
        facts: [
          ["Signer", "omni-relayer.bridge.near"],
          ["Receiver", "omni.bridge.near"],
          ["Method", "fin_transfer"],
        ],
        sees: ["BNB arriving on NEAR through the Omni bridge."],
        hidden: ["Nothing"],
        signer: "omni-relayer.bridge.near",
      },
      {
        n: 15,
        chain: "near",
        hash: "FXsJw1bjSmwYs8YLNAqgQthakesbCQfzPvdpyugAxpiw",
        label: "Swap",
        at: null,
        about:
          "The same run's NEAR side: the swap into a Confidential Intents account on NEAR's private shard, then a signed release.",
        proves:
          "NearBlocks shows the transaction succeeded, with the signer, receiver and method recorded.",
        record: "evidence/chain/near-private-shard.json",
        facts: [
          ["Signer", "intents.near"],
          ["Receiver", "intents.near"],
          ["Method", "execute_intents"],
        ],
        sees: ["A NEAR Intents transaction on intents.near that succeeded."],
        hidden: ["Amounts and account"],
        signer: "intents.near",
      },
      {
        n: 16,
        chain: "near",
        hash: "7okiX5yPTRH2ck5Rec5HaFW6mt6vBn517MV3d59Y6iFz",
        label: "Release",
        at: null,
        about:
          "The same run's NEAR side: the swap into a Confidential Intents account on NEAR's private shard, then a signed release.",
        proves:
          "NearBlocks shows the transaction succeeded, with the signer, receiver and method recorded.",
        record: "evidence/chain/near-private-shard.json",
        facts: [
          ["Signer", "intents.near"],
          ["Receiver", "intents.near"],
          ["Method", "execute_intents"],
        ],
        sees: ["A NEAR Intents transaction on intents.near that succeeded."],
        hidden: ["Amounts and account"],
        signer: "intents.near",
      },
      {
        n: 17,
        chain: "near",
        hash: "HGu9oYqzxu8UiYTTwoLzt3LzgjuAk1t4FJdg2oMWEN7a",
        label: "Settlement",
        at: null,
        about:
          "The same run's NEAR side: the swap into a Confidential Intents account on NEAR's private shard, then a signed release.",
        proves:
          "NearBlocks shows the transaction succeeded, with the signer, receiver and method recorded.",
        record: "evidence/chain/near-private-shard.json",
        facts: [
          ["Signer", "intents.near"],
          ["Receiver", "intents.near"],
          ["Method", "execute_intents"],
        ],
        sees: ["A NEAR Intents transaction on intents.near that succeeded."],
        hidden: ["Amounts and account"],
        signer: "intents.near",
      },
      {
        n: 18,
        chain: "zec",
        hash: "808acd4ee0998d45bc4f22b2ce281936e67c3cfae55c27e0a2056e0546e06d68",
        label: "Payout, 0.01028171 ZEC",
        at: "2026-12-22T08:38:50Z",
        about:
          "The Dec 22 run's payout: 0.01028171 ZEC to a shielded Zcash address, as 1Click reports it delivered.",
        proves:
          "Rechecked on Blockchair: the transaction is in block 3703049 and moved 0.01040171 ZEC from 1Click's transparent address into the shielded pool. 1Click's status for the release reports 0.01028171 ZEC delivered (amountOut) and names this transaction. The 0.00012 ZEC difference is inside the shielded part, so no explorer shows it; the same 12,000-zatoshi gap appears on the Dec 18 bridge's payout. Who received it is shielded, so no explorer shows the recipient.",
        record: "evidence/chain/zcash-shielded-payout.json",
        facts: [
          ["Paid by", "1Click's address"],
          ["Into the shielded pool", "0.01040171 ZEC"],
          ["1Click delivered", "0.01028171 ZEC"],
          ["Block", "3703049"],
        ],
        sees: ["1Click paying ZEC into the shielded pool."],
        hidden: ["Recipient"],
      },
    ],
  },
  {
    title: "Dec 22–24 · Keep",
    txs: [
      {
        n: 19,
        chain: "bnb",
        hash: "0xbec85837c5ff06f4525b6e53ca98db7df14cc74a413b0ad6c0c7aaced43d4334",
        label: "Deposit, 0.02 BNB",
        at: "2026-12-22T09:28:32Z",
        about:
          "The Underpass live app deposits 0.02 BNB into Privacy Pools v2 on BNB Chain mainnet, from a throwaway test wallet.",
        proves:
          "The pool deposit is a real mainnet transaction to the official Privacy Pools v2 Entrypoint, and the pool already held 116 earlier BNB deposits when it landed.",
        record: "evidence/chain/bsc-pool-deposit.json",
        facts: [
          ["From", "0x5b86…8b74 (throwaway test wallet (not the owner's wallet))"],
          ["To", "Privacy Pools v2 Entrypoint"],
          ["Amount", "0.02 BNB"],
          ["Block", "140808865"],
        ],
        sees: ["This wallet depositing 0.02 BNB into Privacy Pools."],
        hidden: ["Which withdrawal spends it"],
      },
      {
        n: 29,
        chain: "bnb",
        hash: "0x5dd814f66aefd6b6d4839c6b2a43efc09431107294032a1cd0544f904512ed28",
        label: "Withdrawal",
        at: "2026-12-23T21:47:21Z",
        about: "The relayer withdraws a 0.02 BNB note from the pool to a fresh one-time address.",
        proves:
          "The withdrawal is sent by the relayer, not by the wallet that deposited. 7 other BNB deposits entered the pool in between.",
        record: "evidence/chain/test-keep/1-withdrawal.json",
        facts: [
          ["Sent by", "Privacy Pools relayer"],
          ["Paid to", "0xb9ef…138f (one-time address)"],
          ["Withdrawn", "0.019999919 BNB"],
          ["Relayer fee", "0.000080919 BNB"],
          ["Deposits between deposit and withdrawal", "7"],
          ["Block", "141099236"],
        ],
        sees: ["The relayer withdrawing 0.02 BNB to a fresh one-time address."],
        hidden: ["Which deposit"],
      },
      {
        n: 30,
        chain: "bnb",
        hash: "0xb19a6fc4c31e02b136cfc143aa7755290617443ade8b0f4e15b24f99e10238ce",
        label: "Swap deposit",
        at: "2026-12-23T21:47:26Z",
        about:
          "The one-time address sends the BNB into a confidential BNB→ZEC swap that pays a private account on NEAR's private shard.",
        proves:
          "1Click's status for this swap, recorded on Dec 25, names a private account as the recipient, not a Zcash address.",
        record: "evidence/chain/test-keep/2-forward.json",
        facts: [
          ["From", "0xb9ef…138f (one-time address)"],
          ["To", '1Click deposit address of a confidentiality "advanced" quote'],
          ["Amount", "0.0199169 BNB"],
          ["Received on the private shard", "0.01257738 ZEC"],
          ["Block", "141099246"],
        ],
        sees: ["The one-time address paying 1Click, 5 seconds after the withdrawal."],
        hidden: ["Where it goes next"],
      },
      {
        n: 31,
        chain: "zec",
        hash: "85794a87002907fcaead96d076f57ccbac6dda3231ce551eab430796c9e54409",
        label: "Payout, 0.01193738 ZEC",
        at: "2026-12-24T08:17:17Z",
        about:
          "The ZEC leaves NEAR's private shard 10 h 29 min later, for a shielded Zcash address.",
        proves:
          "The payout is a real Zcash transaction into the shielded pool. What ties it to the held ZEC is the app's transfer page and 1Click's status for the release.",
        record: "evidence/chain/test-keep/3-zcash.json",
        facts: [
          ["Paid by", "1Click's address"],
          ["Into the shielded pool", "0.01200738 ZEC"],
          ["1Click delivered", "0.01193738 ZEC"],
          ["Held for", "10 h 29 min"],
          ["Block", "3709895"],
        ],
        sees: ["1Click paying ZEC into the shielded pool, hours after the withdrawal."],
        hidden: ["Recipient"],
      },
    ],
  },
  {
    title: "Dec 18–22 · Keep",
    txs: [
      {
        n: 20,
        chain: "bnb",
        hash: "0x1ecccc99425616b85eb2e58d30971480466c515eb0c6eb7bd4938541943c4167",
        label: "Deposit, 0.02 BNB",
        at: "2026-12-18T15:59:43Z",
        about:
          "Step 1 of a real Keep in Zcash transfer made in the Underpass app: 0.02 BNB deposited into Privacy Pools v2 from the project owner's own wallet.",
        proves:
          "The money starts at a known public wallet. Everything after this step has to be checked for a public link back to it.",
        record: "evidence/chain/bridge-out/1-deposit.json",
        facts: [
          [
            "From",
            "0x747d…8404 (the project owner's own wallet, published with the owner's consent)",
          ],
          ["To", "Privacy Pools v2 Entrypoint"],
          ["Amount", "0.02 BNB"],
          ["Block", "140093314"],
        ],
        sees: ["The owner's public wallet depositing 0.02 BNB into Privacy Pools."],
        hidden: ["Which withdrawal spends it"],
      },
      {
        n: 21,
        chain: "bnb",
        hash: "0x7d933903f458d7a06fa86aa49fec210bf98fa5b884f6b99eeeadf06ff24120f7",
        label: "Withdrawal",
        at: "2026-12-22T15:25:57Z",
        about:
          "Step 2: the relayer withdraws the note from the pool to a fresh one-time address, after the anonymity gate opened.",
        proves:
          "The withdrawal is sent by the relayer, not by the deposit wallet, and pays an address with no earlier history. 7 other BNB deposits entered the pool between step 1 and this one.",
        record: "evidence/chain/bridge-out/2-withdrawal.json",
        facts: [
          ["Sent by", "Privacy Pools relayer"],
          ["Paid to", "0x4587…b07f (one-time address)"],
          ["Withdrawn", "0.019999919 BNB"],
          ["Relayer fee", "0.000080919 BNB"],
          [
            "Deposits that could have funded it",
            "72, 29 of them exactly 0.02 BNB, leaving out the 47 that ragequits name",
          ],
          ["Deposits between deposit and withdrawal", "7"],
          ["Block", "140856489"],
        ],
        sees: [
          "The relayer withdrawing 0.02 BNB to a fresh one-time address. The depositing wallet signs nothing here.",
        ],
        hidden: ["Which deposit"],
      },
      {
        n: 22,
        chain: "bnb",
        hash: "0x4b03f18e1cdaec8bd43ad30aefdde7209f3dc8e9063c769cd2508efda0dfb29c",
        label: "Swap deposit",
        at: "2026-12-22T15:26:02Z",
        about:
          "Step 3: the one-time address forwards the BNB to the NEAR Intents (1Click) deposit address of a confidential BNB→ZEC quote.",
        proves:
          "The only spend from the one-time address goes straight into the confidential swap, five seconds after the withdrawal.",
        record: "evidence/chain/bridge-out/3-forward.json",
        facts: [
          ["From", "0x4587…b07f (one-time address (the withdrawal recipient))"],
          ["To", '1Click deposit address of a confidentiality "advanced" quote'],
          ["Amount", "0.0199169 BNB"],
          ["Block", "140856500"],
        ],
        sees: [
          "The one-time address paying 1Click's deposit address, 5 seconds after the withdrawal.",
        ],
        hidden: ["The depositing wallet"],
      },
      {
        n: 23,
        chain: "near",
        hash: "4z4GYA4atQsViNv1EFwurmZcyWcNgHFSwQkMngGBY3eF",
        label: "Arrival on NEAR",
        at: null,
        about:
          "Step 4: the swap on NEAR, as 1Click reported it (nearTxHashes), each checked on NearBlocks.",
        proves:
          "The BNB arrived on NEAR through the Omni bridge and the swap ran as intents on intents.near.",
        record: "evidence/chain/bridge-out/4-near.json",
        facts: [
          ["Signer", "omni-relayer.bridge.near"],
          ["Receiver", "omni.bridge.near"],
          ["Method", "fin_transfer"],
        ],
        sees: ["BNB arriving on NEAR through the Omni bridge."],
        hidden: ["Nothing"],
        signer: "omni-relayer.bridge.near",
      },
      {
        n: 24,
        chain: "near",
        hash: "u8uzUNv1uk8YKkaFzLYvkQStXPRtQcw2sh5S3nkBxgK",
        label: "Swap",
        at: null,
        about:
          "Step 4: the swap on NEAR, as 1Click reported it (nearTxHashes), each checked on NearBlocks.",
        proves:
          "The BNB arrived on NEAR through the Omni bridge and the swap ran as intents on intents.near.",
        record: "evidence/chain/bridge-out/4-near.json",
        facts: [
          ["Signer", "intents.near"],
          ["Receiver", "intents.near"],
          ["Method", "execute_intents"],
        ],
        sees: ["A NEAR Intents transaction on intents.near that succeeded."],
        hidden: ["Amounts and account"],
        signer: "intents.near",
      },
      {
        n: 25,
        chain: "near",
        hash: "5f4py3HsT5dqbK4qrTTCFfaD2yNj3c8zao5GtPEVT3ZP",
        label: "Swap",
        at: null,
        about:
          "Step 4: the swap on NEAR, as 1Click reported it (nearTxHashes), each checked on NearBlocks.",
        proves:
          "The BNB arrived on NEAR through the Omni bridge and the swap ran as intents on intents.near.",
        record: "evidence/chain/bridge-out/4-near.json",
        facts: [
          ["Signer", "intents.near"],
          ["Receiver", "intents.near"],
          ["Method", "execute_intents"],
        ],
        sees: ["A NEAR Intents transaction on intents.near that succeeded."],
        hidden: ["Amounts and account"],
        signer: "intents.near",
      },
      {
        n: 26,
        chain: "near",
        hash: "J6s1gRF2d842tZMZpFpPo5H4TK6exreJJbYbChSxkk6h",
        label: "Settlement",
        at: null,
        about:
          "Step 4: the swap on NEAR, as 1Click reported it (nearTxHashes), each checked on NearBlocks.",
        proves:
          "The BNB arrived on NEAR through the Omni bridge and the swap ran as intents on intents.near.",
        record: "evidence/chain/bridge-out/4-near.json",
        facts: [
          ["Signer", "intents.near"],
          ["Receiver", "intents.near"],
          ["Method", "execute_intents"],
        ],
        sees: ["A NEAR Intents transaction on intents.near that succeeded."],
        hidden: ["Amounts and account"],
        signer: "intents.near",
      },
      {
        n: 27,
        chain: "zec",
        hash: "53ee577edf2fa915d4fbfb41775ada67549f0770a33c9f0792bf65638d8ac644",
        label: "Payout, 0.01415297 ZEC",
        at: "2026-12-22T15:28:59Z",
        about: "Step 5: the ZEC payout to the owner's shielded Zcash address.",
        proves:
          "The payout is a Zcash mainnet transaction into the shielded pool. Zcash explorers don't show the recipient; NearBlocks does, inside the swap's intent.",
        record: "evidence/chain/bridge-out/5-zcash.json",
        facts: [
          ["Paid by", "1Click's address"],
          ["Into the shielded pool", "0.01427297 ZEC"],
          ["1Click delivered", "0.01415297 ZEC"],
          ["Block", "3704024"],
        ],
        sees: ["1Click paying ZEC into the shielded pool."],
        hidden: ["Recipient"],
      },
    ],
  },
];

export const TRAIL_TXS: TrailTx[] = TRAIL.flatMap((r) => r.txs);
