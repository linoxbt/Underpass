# Underpass

**Earn it where everyone looks. Keep it where no one can. Spend it without a trail.**

Pay people on BNB Chain from shielded Zcash. No payment names your wallet, or anyone else you paid.

For someone who pays freelancers in USDT or BNB and doesn't want each of them to see their wallet, its balance and everyone else they pay.

**Live app:** [underpass.linoxbt.tech](https://underpass.linoxbt.tech) · **Video:** not published yet · **Code:** [github.com/linoxbt/Underpass](https://github.com/linoxbt/Underpass) · **Verify:** [what `pnpm verify` checks, and its output](evidence/verify.md) · **Find who paid:** [underpass.linoxbt.tech/replay](https://underpass.linoxbt.tech/replay)

## What it has done

<!-- prettier-ignore-start -->
<!-- proof:start (written by scripts/fill-readme.mjs from evidence/claims.json; do not edit by hand) -->

**On Dec 23, 2026 one approval in NoirWallet spent shielded ZEC into a Pocket on NEAR's private shard. 62 minutes later it paid three people on BNB Chain exactly 1.00, 2.00 and 3.00 USDT. The Zcash payment has 0 transparent inputs, so no explorer names who paid. Before that, on Dec 18, 0.02 BNB left a public wallet and arrived on Dec 22 as 0.01415297 ZEC shielded, through 4 addresses, none of them that wallet.**

| Date | Result | Value | Proof |
| --- | --- | --- | --- |
| Dec 23 | Spent from shielded ZEC with one NoirWallet approval, held on NEAR's private shard, then paid to three people on BNB Chain in a browser on the live site: USDT each received | 1.00, 2.00, 3.00 | [Zcash payment](https://blockchair.com/zcash/transaction/143ef9444e042c359d12637469abd510e8adc07f95971c6255e255960713a8b0) · [payout 1](https://bscscan.com/tx/0x146ca686bf20354217d6110d23d7286f109ee1d2f82dae5db0ebb0a757d383ae) · [payout 2](https://bscscan.com/tx/0xd38e34089c2bfbc4d122e3c4c3c316f40ed4b2c47c2f625de808d947f93d6f07) · [payout 3](https://bscscan.com/tx/0x6145b4ff12d89bf20b276838a894c364c1c3ce013226b8c66c3f293384fdd7b7) · [record](evidence/chain/pay-people/payouts.json) |
| Dec 23 | Transparent inputs of that Zcash payment, which an explorer would show as the payer | 0: paid from the shielded pool | [Zcash transaction](https://blockchair.com/zcash/transaction/143ef9444e042c359d12637469abd510e8adc07f95971c6255e255960713a8b0) · [screens](evidence/chain/browser-2026-12-23/screens/) |
| Dec 23 | Minutes the ZEC sat on NEAR's private shard before the first payout | 62 | [trace it yourself](https://underpass.linoxbt.tech/app/trace#transactions) |
| Dec 23 | After 2 hours on NEAR's private shard, ZEC the emptied Pocket sent back to shielded Zcash | 0.00596277 ZEC | [Zcash transaction](https://blockchair.com/zcash/transaction/e82ebb5ae2d4e62e365e2322d285689e8430a6283fb8f404530e778d08867399) · [record](evidence/chain/browser-2026-12-23/5-pocket-empty.json) |
| Dec 18–22 | A Keep in Zcash transfer in the live app, BNB Chain → Privacy Pools v2 → confidential NEAR Intents swap → shielded ZEC: addresses on its payout path that are the depositing wallet | 0 of 4 | [deposit](https://bscscan.com/tx/0x1ecccc99425616b85eb2e58d30971480466c515eb0c6eb7bd4938541943c4167) · [withdrawal](https://bscscan.com/tx/0x7d933903f458d7a06fa86aa49fec210bf98fa5b884f6b99eeeadf06ff24120f7) · [forward](https://bscscan.com/tx/0x4b03f18e1cdaec8bd43ad30aefdde7209f3dc8e9063c769cd2508efda0dfb29c) · [record](evidence/runs/bridge-out.json) |
| Dec 22 | Shielded ZEC 1Click delivered for its 0.02 BNB, with confidentiality `advanced` | 0.01415297 ZEC | [Zcash transaction](https://blockchair.com/zcash/transaction/53ee577edf2fa915d4fbfb41775ada67549f0770a33c9f0792bf65638d8ac644) · [NEAR transaction](https://nearblocks.io/txns/4z4GYA4atQsViNv1EFwurmZcyWcNgHFSwQkMngGBY3eF) |
| Dec 22 | Baseline: the same swap without the pool, wallets it traces to | 1 | [BscScan](https://bscscan.com/tx/0x3722a919a79f72c2f4231e5ccd94dbdef07d366b53f3b7360fb41adfe553e276) · [observer baseline](evidence/baseline/observer.md) |
| Dec 18–22 | The limit on that privacy: deposits of exactly 0.02 BNB the withdrawal could have spent, its own included, in a pool that takes about 1 BNB deposit a day | 30 same size; 32 deposits in 30 days | [trace it yourself](https://underpass.linoxbt.tech/app/trace) |

Each row is a VERIFIED claim in [the claims file](evidence/claims.json); every checked result is [after Limits](#every-checked-result).

<!-- proof:end -->
<!-- prettier-ignore-end -->

## 4 clicks for judges

No install, no key, no wallet.

1. **The shielded payment.** [Zcash transaction 143ef944…](https://blockchair.com/zcash/transaction/143ef9444e042c359d12637469abd510e8adc07f95971c6255e255960713a8b0): NoirWallet pays 1Click's deposit address from the shielded pool on Dec 23. It has no transparent input, so no explorer shows who paid.
2. **What landed on BNB Chain.** [BNB Chain transaction 0x146ca6…](https://bscscan.com/tx/0x146ca686bf20354217d6110d23d7286f109ee1d2f82dae5db0ebb0a757d383ae): NEAR Intents' contract pays a person exactly 1.00 USDT about an hour later. The other two payments are in [the record](evidence/chain/pay-people/payouts.json).
3. **The other direction.** [Zcash transaction 53ee577e…](https://blockchair.com/zcash/transaction/53ee577edf2fa915d4fbfb41775ada67549f0770a33c9f0792bf65638d8ac644): BNB that entered Privacy Pools v2 from a public wallet on Dec 18 arrives as shielded ZEC on Dec 22. No explorer shows the recipient.
4. **Try to find who paid.** [The replay](https://underpass.linoxbt.tech/replay) walks through this payment and searches its public records for any address you paste. [Trace](https://underpass.linoxbt.tech/app/trace) does the same for the Dec 18 bridge.

## Limits

- **No second person has used Underpass yet.** The three payees are the owner's own throwaway test accounts, and their USDT goes back to the owner.
- **The largest group paid is three.** They were paid minutes apart, close enough to guess one payer. Lists of up to 20 and the random wait between people have not run with real funds.
- **The Dec 18 bridge is public on purpose.** It is the owner's own wallet; a user's transfer has no such page.
- **The crowd is a count, not proof of anonymity.** 73 earlier deposits could have funded the withdrawal, 30 of them the same 0.02 BNB. Matching amounts and timing leaves fewer.
- **The pool is quiet:** 32 deposits in 30 days, so the 5-deposit wait takes 3 to 5 days.
- **The Dec 22 run skipped the pool and the wait.** It shows the NEAR and Zcash half only.
- **The Bring back transfer (ZEC → BNB) is paid but not finished.** Its 0.01329954 ZEC is held on NEAR's private shard; the 0.02 BNB has not reached the pool yet.
- **Confidentiality is 1Click's word.** Its status reports `advanced`; its signature doesn't cover that field.
- **USDT has run only as a payout.** USDT pay-in, split payouts and Withdraw are unit-tested but not run with real funds.
- **The mainnet-fork deposit test failed** while 1Click quoted no pair on Dec 23, and has not been rerun. The failure is kept.
- **Not audited.** It has no contracts of its own and uses the official Privacy Pools v2 contracts.

<!-- prettier-ignore-start -->
<!-- unverified:start (written by scripts/fill-readme.mjs from evidence/claims.json; do not edit by hand) -->
- **Not shown yet:** the throwaway test deposit (Dec 22) reaches Zcash with no on-chain link to its wallet: its anonymity wait ended on Dec 23; the withdrawal waits out its random 1–12 h delay, then the open app tab finishes it.
- **Not shown yet:** a pay link paid in shielded ZEC from NoirWallet lands as a fresh Privacy Pools note on BNB Chain: pay links are built and unit-tested, but no link has been paid with real funds yet.
- **Not shown yet:** one shielded ZEC payment from NoirWallet pays two freelancers' pay links, and each lands as that freelancer's own Privacy Pools note on BNB Chain: invoices are built and unit-tested; no funded run has paid two pay links from one Zcash payment yet.
- **Not shown yet:** a Pocket filled from NoirWallet holds ZEC on NEAR's private shard for two hours or more, then spends into the Privacy Pool: a Pocket held ZEC for 2 hours on Dec 23, paid three people and sent the rest back to Zcash; it has not spent into the pool, which takes at least 0.02 BNB (about 0.0126 ZEC).
<!-- unverified:end -->
<!-- prettier-ignore-end -->

The full list is in [docs/limits.md](docs/limits.md).

## For the judges

| Track · criterion                                                        | Link                                                                                                                                              | Function                                                                                                                                                   | Result                                                               |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| **Privacy Pools** · real-world usefulness (30%)                          | [BNB earnings moved to Zcash](https://bscscan.com/tx/0x1ecccc99425616b85eb2e58d30971480466c515eb0c6eb7bd4938541943c4167)                          | `advanceBridgeOut` in `apps/web/src/lib/flows/out.ts`                                                                                                      | 0 of 4 payout addresses are the depositing wallet                    |
| **Privacy Pools** · use of v2 features (25%)                             | [relayed withdrawal](https://bscscan.com/tx/0x7d933903f458d7a06fa86aa49fec210bf98fa5b884f6b99eeeadf06ff24120f7)                                   | `apps/web/src/lib/pools.ts` (SDK session); deposit, relayed withdrawal and ragequit in `out.ts`                                                            | 7 deposits between deposit and withdrawal                            |
| **Privacy Pools** · user experience (20%)                                | [Keep](https://underpass.linoxbt.tech/app/keep)                                                                                                   | `crowdFor` and `waitFor` in `packages/core/src/crowd.ts`                                                                                                   | shows the crowd and the wait for your exact amount                   |
| **Privacy Pools** · privacy design (15%)                                 | [Trace](https://underpass.linoxbt.tech/app/trace), [observer baseline](evidence/baseline/observer.md)                                             | `evaluateGate` in `packages/core/src/gate.ts`                                                                                                              | 73 possible funders, 30 the same size; 1 without the pool            |
| **Privacy Pools** · technical execution (10%)                            | [verify output](evidence/verify.md)                                                                                                               | `pnpm verify` in `scripts/verify.mjs`                                                                                                                      | every row above rechecked from public data                           |
| **NEAR Intents** · originality (no weight published)                     | [Find who paid](https://underpass.linoxbt.tech/replay)                                                                                            | `addPocketSpend` in `apps/web/src/lib/flows/group.ts`                                                                                                      | 3 people paid from one private account; no payment names the others  |
| **NEAR Intents** · real-world use and target user (no weight published)  | [USDT to a person](https://bscscan.com/tx/0x146ca686bf20354217d6110d23d7286f109ee1d2f82dae5db0ebb0a757d383ae)                                     | `parsePayList` and `checkGroup` in `packages/core/src/group.ts`                                                                                            | exactly 1.00, 2.00 and 3.00 USDT received                            |
| **NEAR Intents** · production readiness (no weight published)            | [status](https://underpass.linoxbt.tech/app/trace#status)                                                                                         | `getQuote` in `apps/web/src/lib/oneclick.ts`; `checkQuote` in `packages/core/src/oneclick-response.ts`; `checkPayoutIntent` in `packages/core/src/hold.ts` | 37 of 37 bad inputs refused; 37 hourly runs kept, 4 with 1Click down |
| **Zcash × NoirWallet** · functionality (no weight published)             | [NoirWallet payment](https://blockchair.com/zcash/transaction/143ef9444e042c359d12637469abd510e8adc07f95971c6255e255960713a8b0)                   | `startPocket` and `addPocketSpend` in `apps/web/src/lib/flows/group.ts`                                                                                    | 0 transparent inputs                                                 |
| **Zcash × NoirWallet** · practical ZEC adoption (no weight published)    | [ZEC sent back to the shielded wallet](https://blockchair.com/zcash/transaction/e82ebb5ae2d4e62e365e2322d285689e8430a6283fb8f404530e778d08867399) | `shieldedPayoutAddress` in `packages/core/src/zcash.ts`                                                                                                    | every payout address is shielded; transparent ones are refused       |
| **Zcash × NoirWallet** · value to BNB Chain (no weight published)        | [USDT landing on BNB Chain](https://bscscan.com/tx/0xd38e34089c2bfbc4d122e3c4c3c316f40ed4b2c47c2f625de808d947f93d6f07)                            | `addPocketSpend` in `apps/web/src/lib/flows/group.ts`                                                                                                      | ZEC becomes USDT for 3 BNB Chain addresses                           |
| **Zcash × NoirWallet** · UX and adoption potential (no weight published) | [Spend](https://underpass.linoxbt.tech/app/send)                                                                                                  | NoirWallet through the Zcash Wallet Adapter in `apps/web/src/lib/zcash.tsx`                                                                                | 1 approval for the whole list                                        |

## Every checked result

<!-- prettier-ignore-start -->
<!-- results:start (written by scripts/fill-readme.mjs from evidence/claims.json; do not edit by hand) -->

`pnpm verify` rechecks each row against BNB Chain mainnet, the ASP's public snapshot, 1Click's status, NearBlocks and Blockchair, with no wallet and no key, and exits 1 if any differs.

| Date | Result | Value | Proof |
| --- | --- | --- | --- |
| Dec 23 | Paid from a Pocket in a browser on the live site: USDT three people on BNB Chain received, from one NoirWallet payment | 1.00, 2.00, 3.00 | [payout 1](https://bscscan.com/tx/0x146ca686bf20354217d6110d23d7286f109ee1d2f82dae5db0ebb0a757d383ae) · [payout 2](https://bscscan.com/tx/0xd38e34089c2bfbc4d122e3c4c3c316f40ed4b2c47c2f625de808d947f93d6f07) · [payout 3](https://bscscan.com/tx/0x6145b4ff12d89bf20b276838a894c364c1c3ce013226b8c66c3f293384fdd7b7) · [record](evidence/chain/pay-people/payouts.json) |
| Dec 23 | Minutes the ZEC sat on NEAR's private shard between the NoirWallet payment and the first payout | 62 | [record](evidence/chain/pay-people/payouts.json) |
| Dec 23 | After 2 hours on NEAR's private shard, ZEC the emptied Pocket sent back to shielded Zcash | 0.00596277 ZEC | [Zcash transaction](https://blockchair.com/zcash/transaction/e82ebb5ae2d4e62e365e2322d285689e8430a6283fb8f404530e778d08867399) · [record](evidence/chain/browser-2026-12-23/5-pocket-empty.json) |
| Dec 23 | Paid in a browser on the live site with one NoirWallet approval: ZEC 1Click took into a Pocket on NEAR's private shard | 0.01500000 ZEC | [Zcash transaction](https://blockchair.com/zcash/transaction/143ef9444e042c359d12637469abd510e8adc07f95971c6255e255960713a8b0) · [record](evidence/chain/browser-2026-12-23/2-pocket.json) · [screens](evidence/chain/browser-2026-12-23/screens/) |
| Dec 23 | Transparent inputs of that payment, which an explorer would show as the payer | 0: paid from the shielded pool | [Zcash transaction](https://blockchair.com/zcash/transaction/143ef9444e042c359d12637469abd510e8adc07f95971c6255e255960713a8b0) · [record](evidence/chain/browser-2026-12-23/2-pocket.json) |
| Dec 23 | Paid the same way: ZEC 1Click took for a Bring back transfer (ZEC → BNB), held on NEAR's private shard for a random 2–12 h before it pays 0.02 BNB into the pool | 0.01329954 ZEC | [Zcash transaction](https://blockchair.com/zcash/transaction/fea6c23e5687e9f21de049cc750d5bbb5904ba5caadee1d22dcd26cac6cd7cce) · [record](evidence/chain/browser-2026-12-23/3-hold-in.json) |
| Dec 23 | Transparent inputs of that payment | 0: paid from the shielded pool | [Zcash transaction](https://blockchair.com/zcash/transaction/fea6c23e5687e9f21de049cc750d5bbb5904ba5caadee1d22dcd26cac6cd7cce) · [record](evidence/chain/browser-2026-12-23/3-hold-in.json) |
| Dec 23 | ZEC that NoirWallet's Shield moved into the shielded pool first, from the throwaway test wallet | 0.03546400 ZEC | [Zcash transaction](https://blockchair.com/zcash/transaction/83552a71cf7827821bee605420fd98addded532c700db65a2f4e0d76997e4782) · [record](evidence/chain/browser-2026-12-23/1-shield.json) |
| Dec 23 | A Keep in Zcash transfer pressed in the same browser: BNB deposited into Privacy Pools v2 from a throwaway test wallet, still waiting for the ASP | 0.02 BNB | [BscScan](https://bscscan.com/tx/0x90827af35662752b7cb4938aeac9a15b62322d5226dc0f00b44ccc6bb6f95a87) · [record](evidence/chain/browser-2026-12-23/4-bridge-out-deposit.json) · [run](evidence/runs/2026-12-23T19-08Z-browser-noirwallet-PASS.json) |
| Dec 18–22 | A Keep in Zcash transfer in the live app: BNB Chain wallet → Privacy Pools v2 → relayed withdrawal → confidential NEAR Intents swap → shielded ZEC. Addresses on its payout path that are the depositing wallet | 0 of 4 | [deposit](https://bscscan.com/tx/0x1ecccc99425616b85eb2e58d30971480466c515eb0c6eb7bd4938541943c4167) · [withdrawal](https://bscscan.com/tx/0x7d933903f458d7a06fa86aa49fec210bf98fa5b884f6b99eeeadf06ff24120f7) · [forward](https://bscscan.com/tx/0x4b03f18e1cdaec8bd43ad30aefdde7209f3dc8e9063c769cd2508efda0dfb29c) · [payout](https://blockchair.com/zcash/transaction/53ee577edf2fa915d4fbfb41775ada67549f0770a33c9f0792bf65638d8ac644) · [record](evidence/chain/bridge-out/2-withdrawal.json) |
| Dec 22 | ZEC that 1Click reports it delivered to the shielded address (the transaction moved 0.00012 ZEC more into the shielded pool) | 0.01415297 ZEC | [Zcash transaction](https://blockchair.com/zcash/transaction/53ee577edf2fa915d4fbfb41775ada67549f0770a33c9f0792bf65638d8ac644) · [record](evidence/chain/bridge-out/3-forward.json) |
| Dec 22 | Confidentiality of its NEAR Intents swap, from 1Click's status | `advanced` | [NEAR transaction](https://nearblocks.io/txns/4z4GYA4atQsViNv1EFwurmZcyWcNgHFSwQkMngGBY3eF) · [record](evidence/chain/bridge-out/3-forward.json) |
| Dec 22 | NEAR transactions of that swap, all succeeded | 4 | [record](evidence/chain/bridge-out/4-near.json) |
| Dec 18 | BNB deposits already in the pool when its 0.02 BNB went in | 111 | [record](evidence/chain/bridge-out/1-deposit.json) |
| Dec 18–22 | BNB deposits that came in between its deposit and its withdrawal | 7 | [record](evidence/chain/bridge-out/2-withdrawal.json) |
| Dec 22 | Deposits made before the withdrawal that could have funded it | 73 | [record](evidence/chain/bridge-out/2-withdrawal.json) |
| Dec 22 | Of those, deposits of exactly 0.02 BNB, the same size | 30 | [record](evidence/chain/bridge-out/2-withdrawal.json) |
| Nov 23 – Dec 22 | BNB deposits into the pool in 30 days, which set how long the 5-deposit wait takes | 32, about 1 a day | [ASP snapshot](https://api-v2.0xbow.io/56/public/event-snapshot/payload?entrypoint=0xca1e072236D231130059eeA6Bfceb7F4e9a1F0C3) |
| Dec 23 | Bad inputs from a frozen set that the app refuses before paying, signing or sending | 37 of 37; 8 of 8 good inputs accepted | [run](evidence/runs/2026-12-23T09-20-14-449Z-refusals-PASS.json) · [set](evidence/frozen/refusals.json) |
| Dec 23 | Of those, tampered 1Click quotes that only the quote signature stops | 2 | [run](evidence/runs/2026-12-23T09-20-16-232Z-refusals-without-signature-FAIL.json) |
| Dec 21–23 | Hourly NEAR Intents status runs of the live site, failures kept | 37 (4 with 1Click quoting down) | [status page](https://underpass.linoxbt.tech/app/trace#status) · [runs](evidence/runs/2026-12-23T09-20-32Z-near-health-PARTIAL.json) |
| Dec 21–23 | Of those, runs where a private account signed in and read its balance | 37 of 37 | [runs](evidence/runs/2026-12-23T09-20-32Z-near-health-PARTIAL.json) |
| Dec 22 | The NEAR and Zcash half alone, no pool and no wait: ZEC 1Click delivered after a hold on NEAR's private shard | 0.01028171 ZEC | [BNB in](https://bscscan.com/tx/0x3722a919a79f72c2f4231e5ccd94dbdef07d366b53f3b7360fb41adfe553e276) · [Zcash out](https://blockchair.com/zcash/transaction/808acd4ee0998d45bc4f22b2ce281936e67c3cfae55c27e0a2056e0546e06d68) · [record](evidence/chain/zcash-shielded-payout.json) |
| Dec 22 | Baseline, the same swap without the pool: wallets it traces to | 1 | [BscScan](https://bscscan.com/tx/0x3722a919a79f72c2f4231e5ccd94dbdef07d366b53f3b7360fb41adfe553e276) · [record](evidence/chain/bsc-direct-swap.json) |
| Dec 22 | A second, throwaway test deposit through the live app, still waiting: BNB deposits already in the pool | 116 | [BscScan](https://bscscan.com/tx/0xbec85837c5ff06f4525b6e53ca98db7df14cc74a413b0ad6c0c7aaced43d4334) · [record](evidence/chain/bsc-pool-deposit.json) |
| Dec 24 | Unit tests passing | 1,661 in 57 files | [run](evidence/runs/2026-12-24T01-34-22-516Z-unit-PASS.json) |
| Dec 17–22 | Failed live runs kept, never deleted | 3 | [runs](evidence/runs/) |

<!-- results:end -->
<!-- prettier-ignore-end -->

## How it works

**Keep in Zcash (BNB → shielded ZEC).** Your wallet deposits BNB into Privacy Pools v2. After the ASP approves it and 5 later deposits and 24 hours have passed, the 0xbow relayer withdraws the note to a one-time address made in your browser. That address pays 1Click, and 1Click pays ZEC to your shielded address. With the hold on, the ZEC first waits a random 2–12 h on NEAR's private shard.

**Bring back to BNB Chain (shielded ZEC → BNB).** NoirWallet pays a 1Click quote from its shielded balance. The BNB lands on a one-time address, which deposits it into the pool as a note no wallet of yours owns. **Withdraw** sends it later to any address you name.

**Pay people and Pocket.** NoirWallet pays once into an account on NEAR's private shard owned by a one-time key. Each spend is one signed intent: exact BNB or USDT to a BNB Chain address, ZEC to a shielded address, or BNB into the pool. **Empty to Zcash** sends the rest back.

**Pay link.** The receiver's browser makes a one-time address and puts it after the `#` of a link, so it never reaches a server. The payer pays it from NoirWallet with one approval, and the receiver's device deposits the BNB into the pool.

Every transfer is a state machine (`packages/core/src/machine.ts`) saved in an encrypted vault in the browser, so a reload resumes where it stopped. Each step, refusal and recovery path is in [docs/technical.md](docs/technical.md).

## Threat model

| Hidden                                                 | Public                                                              |
| ------------------------------------------------------ | ------------------------------------------------------------------- |
| Which BSC wallet funds which Zcash wallet              | That your wallet deposited into Privacy Pools                       |
| Your Zcash balance and history                         | The relayer's withdrawal and the 1Click deposit and payout          |
| The swap's details on NEAR (confidential intents)      | Amounts on BNB Chain                                                |
| Which wallet owns a Bring back note (one-time account) | Your IP address, to the RPC, ASP, relayer, 1Click and the site host |

- **1Click** sees which one-time address paid which Zcash address. The relayer sees the withdrawal's recipient, not who deposited.
- **A quiet pool weakens timing.** About 1 deposit a day means the 5-deposit wait takes 3 to 5 days.
- **Every 1Click quote is checked** against 1Click's signature and the exact request before funds move. The signature doesn't cover confidentiality.
- **Keys live only in the browser.** Clearing site data without the encrypted backup in Settings loses them.

What each service sees, and every residual risk: [docs/technical.md](docs/technical.md#threat-model).

## Sponsor primitives

- **Privacy Pools v2 (0xbow) on BNB Chain** breaks the link: the withdrawal proves it spends one of the pool's deposits without saying which. Without it, a direct swap traces to 1 wallet.
- **NEAR Intents 1Click** carries the money across chains with `confidentiality: "advanced"`, and its private shard can hold the ZEC before payout.
- **Zcash's shielded pool** receives the payout, so the recipient never appears on chain. Transparent addresses are refused.

No Underpass server holds keys or funds: the app is a static site and everything signs in the browser.

## Contracts and services

All on mainnet, from `packages/core/src/network.ts`.

| What                     | Address or endpoint                                              |
| ------------------------ | ---------------------------------------------------------------- |
| Privacy Pools Entrypoint | `0xca1e072236D231130059eeA6Bfceb7F4e9a1F0C3` (BNB Chain)         |
| Privacy Pools Relay      | `0x01a8Fa4dbb60187aD8d3c3d08E7Fb8C14198A461`                     |
| ASP (0xbow)              | `https://api-v2.0xbow.io`                                        |
| NEAR Intents 1Click      | `https://1click.chaindefuser.com`, `confidentiality: "advanced"` |
| Private shard            | verifier `intents.far`                                           |

The full list is in [docs/technical.md](docs/technical.md#contracts-and-services).

## Run it yourself

Requires Node 22.12 or newer and pnpm 10.

```bash
pnpm install
```

```bash
pnpm dev
```

```bash
pnpm verify
```

`pnpm verify` rechecks every VERIFIED claim from public data, with no wallet and no key. `pnpm check` runs everything CI runs. Settings, networks and each test are in [docs/technical.md](docs/technical.md#run-it-yourself).

## License

MIT. See [LICENSE](LICENSE).

Dependency notes: the 1Click SDK is MIT, but some of its runtime dependencies are GPL-3.0, which applies to a distributed bundle. The NoirWallet adapter (`@rhea-finance/zcash-wallet-adapter`) has no license yet; its maintainers list it as pending.
