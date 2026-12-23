# Underpass

**Earn it where everyone looks. Keep it where no one can. Spend it without a trail.**

Get paid in BNB and hold it as shielded Zcash that no one can connect to that wallet.

For a freelancer paid in BNB who doesn't want that wallet to become their Zcash balance. Today a client can follow a plain bridge or swap on BscScan straight to their savings. Tomorrow they bridge once through Underpass, and the receipt shows what an observer can still pair and what they can't. The Dec 18 run below is the owner of Underpass doing exactly that: moving their own BNB earnings into shielded ZEC.

**Live app:** [underpass.linoxbt.tech](https://underpass.linoxbt.tech) · **Video:** not published yet · **Code:** [github.com/linoxbt/Underpass](https://github.com/linoxbt/Underpass) · **Verify:** [what `pnpm verify` checks, and its output](evidence/verify.md) · **Trace it yourself:** [underpass.linoxbt.tech/app/trace](https://underpass.linoxbt.tech/app/trace)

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
| Dec 18–22 | A bridge out in the live app, BNB Chain → Privacy Pools v2 → confidential NEAR Intents swap → shielded ZEC: addresses on its payout path that are the depositing wallet | 0 of 4 | [deposit](https://bscscan.com/tx/0x1ecccc99425616b85eb2e58d30971480466c515eb0c6eb7bd4938541943c4167) · [withdrawal](https://bscscan.com/tx/0x7d933903f458d7a06fa86aa49fec210bf98fa5b884f6b99eeeadf06ff24120f7) · [forward](https://bscscan.com/tx/0x4b03f18e1cdaec8bd43ad30aefdde7209f3dc8e9063c769cd2508efda0dfb29c) · [record](evidence/runs/bridge-out.json) |
| Dec 22 | Shielded ZEC 1Click delivered for its 0.02 BNB, with confidentiality `advanced` | 0.01415297 ZEC | [Zcash transaction](https://blockchair.com/zcash/transaction/53ee577edf2fa915d4fbfb41775ada67549f0770a33c9f0792bf65638d8ac644) · [NEAR transaction](https://nearblocks.io/txns/4z4GYA4atQsViNv1EFwurmZcyWcNgHFSwQkMngGBY3eF) |
| Dec 22 | Baseline: the same swap without the pool, wallets it traces to | 1 | [BscScan](https://bscscan.com/tx/0x3722a919a79f72c2f4231e5ccd94dbdef07d366b53f3b7360fb41adfe553e276) · [observer baseline](evidence/baseline/observer.md) |
| Dec 18–22 | The limit on that privacy: deposits of exactly 0.02 BNB the withdrawal could have spent, its own included, in a pool that takes about 1 BNB deposit a day | 40 same size; 32 deposits in 30 days | [trace it yourself](https://underpass.linoxbt.tech/app/trace) |

Each row is a VERIFIED claim in [the claims file](evidence/claims.json); every checked result is [after Limits](#every-checked-result).

<!-- proof:end -->
<!-- prettier-ignore-end -->

## 4 clicks for judges

No install, no key, no wallet.

1. **The shielded payment.** [Zcash transaction 143ef944…](https://blockchair.com/zcash/transaction/143ef9444e042c359d12637469abd510e8adc07f95971c6255e255960713a8b0): NoirWallet pays 1Click's deposit address from the shielded pool on Dec 23. It has no transparent input, so no explorer shows who paid.
2. **What landed on BNB Chain.** [BNB Chain transaction 0x146ca6…](https://bscscan.com/tx/0x146ca686bf20354217d6110d23d7286f109ee1d2f82dae5db0ebb0a757d383ae): NEAR Intents' contract pays a person exactly 1.00 USDT about an hour later. The other two payments are in [the record](evidence/chain/pay-people/payouts.json).
3. **The other direction.** [Zcash transaction 53ee577e…](https://blockchair.com/zcash/transaction/53ee577edf2fa915d4fbfb41775ada67549f0770a33c9f0792bf65638d8ac644): BNB that entered Privacy Pools v2 from a public wallet on Dec 18 arrives as shielded ZEC on Dec 22. No explorer shows the recipient.
4. **Try to link them.** [Trace](https://underpass.linoxbt.tech/app/trace#transactions) lists this payment's public transactions and traces the Dec 18 bridge from public data only.

## Limits

- **The three payees are the owner's own throwaway test accounts.** They were made for the Dec 23 run, and their USDT goes back to the owner. No second person has used Underpass yet.
- **This bridge is public on purpose.** It was made from the project owner's own wallet, and this README publishes its deposit and its payout side by side. A user's transfer has no such page.
- **The crowd is a count, not a proof of anonymity.** 119 earlier BNB deposits could have funded the withdrawal, but 40 of them were the same 0.02 BNB, and ragequits and already-spent notes are not subtracted. Matching amounts and timing leaves fewer candidates.
- **The pool is quiet.** It took 32 BNB deposits in the 30 days to Dec 23, about 1 a day, so the 5 later deposits the wait asks for take 3 to 5 days. It is not a same-day crowd.
- **The Dec 22 run skipped the pool and the wait.** One wallet paid 1Click straight and the ZEC sat on NEAR's private shard for under a minute. It shows the NEAR and Zcash half only; the full path is the Dec 18 bridge above.
- **The private-shard hold** is on at underpass.linoxbt.tech. A build of this repo has it off unless `NEXT_PUBLIC_ENABLE_HOLD=true`.
- **The bridge in (ZEC → BNB) is paid but not finished.** NoirWallet paid 0.01329954 ZEC on Dec 23 and it is held on NEAR's private shard; the 0.02 BNB it buys has not reached the pool yet, and no note from it has been withdrawn.
- **USDT has run only as a payout,** the three payments above. USDT pay-in, split withdrawals and private exit are built and unit-tested but have not run with real funds, and the app does not offer split or Fast on its first screen.
- **1Click quoted no pair on the morning of Dec 23, 2026 (UTC)**; it was quoting again by 10:19 UTC. The mainnet-fork deposit test failed during that window and has not been rerun. Its failure is kept.
- **Not audited.** No contracts of its own: it uses the official Privacy Pools v2 contracts.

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

Each criterion, and where a judge can check it: a link, the function that does the work, or a number from the claims file.

| Track · criterion                                                        | Link                                                                                                                                                                                         | Function                                                                                                                                                                                                                        | Number                                                                           |
| ------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| **Privacy Pools** · real-world usefulness (30%)                          | [the Dec 18 bridge](https://bscscan.com/tx/0x1ecccc99425616b85eb2e58d30971480466c515eb0c6eb7bd4938541943c4167)                                                                               | `advanceBridgeOut` in `apps/web/src/lib/flows/out.ts`                                                                                                                                                                           | 0 of 4 payout addresses are the depositing wallet                                |
| **Privacy Pools** · use of v2 features (25%)                             | [the relayed withdrawal](https://bscscan.com/tx/0x7d933903f458d7a06fa86aa49fec210bf98fa5b884f6b99eeeadf06ff24120f7)                                                                          | the SDK session in `apps/web/src/lib/pools.ts`; deposit, relayed withdrawal and ragequit in `apps/web/src/lib/flows/out.ts`                                                                                                     | 7 deposits between deposit and withdrawal                                        |
| **Privacy Pools** · user experience (20%)                                | [bridge page](https://underpass.linoxbt.tech/app/bridge)                                                                                                                                     | state machine in `packages/core/src/machine.ts`, resumed across reloads                                                                                                                                                         | 12 of 12 browser checks on phone and desktop, against the live site              |
| **Privacy Pools** · privacy design (15%)                                 | [trace page](https://underpass.linoxbt.tech/app/trace), [observer baseline](evidence/baseline/observer.md)                                                                                   | `evaluateGate` in `packages/core/src/gate.ts`                                                                                                                                                                                   | 119 funders, 40 of the same size; 1 sender without the pool                      |
| **Privacy Pools** · technical execution (10%)                            | [live app](https://underpass.linoxbt.tech)                                                                                                                                                   | `pnpm verify` in `scripts/verify.mjs`                                                                                                                                                                                           | every row above rechecked from public data                                       |
| **NEAR Intents** · originality (no weight published)                     | [the confidential swap](https://nearblocks.io/txns/4z4GYA4atQsViNv1EFwurmZcyWcNgHFSwQkMngGBY3eF)                                                                                             | confidential quote, then the private-shard hold and signed release in `packages/core/src/hold.ts`                                                                                                                               | confidentiality `advanced`, from 1Click's own status                             |
| **NEAR Intents** · real-world use and target user (no weight published)  | [the bridge's swap on NEAR](https://nearblocks.io/txns/4z4GYA4atQsViNv1EFwurmZcyWcNgHFSwQkMngGBY3eF): a freelancer's BNB pay crossing to Zcash without the swap's two sides printed together | `bridgeOutQuote` in `packages/core/src/oneclick.ts`, which sets `DEFAULT_CONFIDENTIALITY` (`advanced`, in `packages/core/src/intents.ts`)                                                                                       | 0.02 BNB in, 0.01415297 ZEC out, confidentiality `advanced` from 1Click's status |
| **NEAR Intents** · production readiness (no weight published)            | [status page](https://underpass.linoxbt.tech/app/trace#status)                                                                                                                               | `getQuote` in `apps/web/src/lib/oneclick.ts` (checks 1Click's signature with the SDK's `verifyQuoteSignature`) and `checkQuote` in `packages/core/src/oneclick-response.ts`; `checkPayoutIntent` in `packages/core/src/hold.ts` | 37 hourly runs kept, 4 with 1Click down; 37 of 37 bad inputs refused             |
| **Zcash × NoirWallet** · functionality (no weight published)             | [NoirWallet payment, Dec 23](https://blockchair.com/zcash/transaction/143ef9444e042c359d12637469abd510e8adc07f95971c6255e255960713a8b0)                                                      | `startPocket` and `addPocketSpend` in `apps/web/src/lib/flows/group.ts`; `shieldedPayoutAddress` in `packages/core/src/zcash.ts` for the other direction                                                                        | 0 transparent inputs; paid out as 1.00, 2.00 and 3.00 USDT                       |
| **Zcash × NoirWallet** · practical ZEC adoption (no weight published)    | [Check the trail](https://underpass.linoxbt.tech/app/trace#transactions)                                                                                                                     | transparent receivers stripped from unified addresses (ZIP 316) in `shieldedPayoutAddress`                                                                                                                                      | both NoirWallet payments on Dec 23 name no payer                                 |
| **Zcash × NoirWallet** · value to BNB Chain (no weight published)        | [USDT landing on BNB Chain](https://bscscan.com/tx/0x146ca686bf20354217d6110d23d7286f109ee1d2f82dae5db0ebb0a757d383ae)                                                                       | `payGroup` in `apps/web/src/lib/flows/group.ts`; `createPayLink` in `apps/web/src/lib/flows/in.ts` for a pay link into the pool (not yet paid with real funds)                                                                  | 1.00, 2.00 and 3.00 USDT to three BNB Chain addresses from one shielded payment  |
| **Zcash × NoirWallet** · UX and adoption potential (no weight published) | [bridge page](https://underpass.linoxbt.tech/app/bridge)                                                                                                                                     | NoirWallet through the Zcash Wallet Adapter in `apps/web/src/lib/zcash.tsx`                                                                                                                                                     | bridge in not yet run with real funds (Limits)                                   |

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
| Dec 23 | Paid the same way: ZEC 1Click took for a bridge in (ZEC → BNB), held on NEAR's private shard for a random 2–12 h before it pays 0.02 BNB into the pool | 0.01329954 ZEC | [Zcash transaction](https://blockchair.com/zcash/transaction/fea6c23e5687e9f21de049cc750d5bbb5904ba5caadee1d22dcd26cac6cd7cce) · [record](evidence/chain/browser-2026-12-23/3-hold-in.json) |
| Dec 23 | Transparent inputs of that payment | 0: paid from the shielded pool | [Zcash transaction](https://blockchair.com/zcash/transaction/fea6c23e5687e9f21de049cc750d5bbb5904ba5caadee1d22dcd26cac6cd7cce) · [record](evidence/chain/browser-2026-12-23/3-hold-in.json) |
| Dec 23 | ZEC that NoirWallet's Shield moved into the shielded pool first, from the throwaway test wallet | 0.03546400 ZEC | [Zcash transaction](https://blockchair.com/zcash/transaction/83552a71cf7827821bee605420fd98addded532c700db65a2f4e0d76997e4782) · [record](evidence/chain/browser-2026-12-23/1-shield.json) |
| Dec 23 | A bridge out pressed in the same browser: BNB deposited into Privacy Pools v2 from a throwaway test wallet, still waiting for the ASP | 0.02 BNB | [BscScan](https://bscscan.com/tx/0x90827af35662752b7cb4938aeac9a15b62322d5226dc0f00b44ccc6bb6f95a87) · [record](evidence/chain/browser-2026-12-23/4-bridge-out-deposit.json) · [run](evidence/runs/2026-12-23T19-08Z-browser-noirwallet-PASS.json) |
| Dec 18–22 | A bridge out in the live app: BNB Chain wallet → Privacy Pools v2 → relayed withdrawal → confidential NEAR Intents swap → shielded ZEC. Addresses on its payout path that are the depositing wallet | 0 of 4 | [deposit](https://bscscan.com/tx/0x1ecccc99425616b85eb2e58d30971480466c515eb0c6eb7bd4938541943c4167) · [withdrawal](https://bscscan.com/tx/0x7d933903f458d7a06fa86aa49fec210bf98fa5b884f6b99eeeadf06ff24120f7) · [forward](https://bscscan.com/tx/0x4b03f18e1cdaec8bd43ad30aefdde7209f3dc8e9063c769cd2508efda0dfb29c) · [payout](https://blockchair.com/zcash/transaction/53ee577edf2fa915d4fbfb41775ada67549f0770a33c9f0792bf65638d8ac644) · [record](evidence/chain/bridge-out/2-withdrawal.json) |
| Dec 22 | ZEC that 1Click reports it delivered to the shielded address (the transaction moved 0.00012 ZEC more into the shielded pool) | 0.01415297 ZEC | [Zcash transaction](https://blockchair.com/zcash/transaction/53ee577edf2fa915d4fbfb41775ada67549f0770a33c9f0792bf65638d8ac644) · [record](evidence/chain/bridge-out/3-forward.json) |
| Dec 22 | Confidentiality of its NEAR Intents swap, from 1Click's status | `advanced` | [NEAR transaction](https://nearblocks.io/txns/4z4GYA4atQsViNv1EFwurmZcyWcNgHFSwQkMngGBY3eF) · [record](evidence/chain/bridge-out/3-forward.json) |
| Dec 22 | NEAR transactions of that swap, all succeeded | 4 | [record](evidence/chain/bridge-out/4-near.json) |
| Dec 18 | BNB deposits already in the pool when its 0.02 BNB went in | 111 | [record](evidence/chain/bridge-out/1-deposit.json) |
| Dec 18–22 | BNB deposits that came in between its deposit and its withdrawal | 7 | [record](evidence/chain/bridge-out/2-withdrawal.json) |
| Dec 22 | Deposits made before the withdrawal that could have funded it | 119 | [record](evidence/chain/bridge-out/2-withdrawal.json) |
| Dec 22 | Of those, deposits of exactly 0.02 BNB, the same size | 40 | [record](evidence/chain/bridge-out/2-withdrawal.json) |
| Nov 23 – Dec 22 | BNB deposits into the pool in 30 days, which set how long the 5-deposit wait takes | 32, about 1 a day | [ASP snapshot](https://api-v2.0xbow.io/56/public/event-snapshot/payload?entrypoint=0xca1e072236D231130059eeA6Bfceb7F4e9a1F0C3) |
| Dec 23 | Bad inputs from a frozen set that the app refuses before paying, signing or sending | 37 of 37; 8 of 8 good inputs accepted | [run](evidence/runs/2026-12-23T09-20-14-449Z-refusals-PASS.json) · [set](evidence/frozen/refusals.json) |
| Dec 23 | Of those, tampered 1Click quotes that only the quote signature stops | 2 | [run](evidence/runs/2026-12-23T09-20-16-232Z-refusals-without-signature-FAIL.json) |
| Dec 21–23 | Hourly NEAR Intents status runs of the live site, failures kept | 37 (4 with 1Click quoting down) | [status page](https://underpass.linoxbt.tech/app/trace#status) · [runs](evidence/runs/2026-12-23T09-20-32Z-near-health-PARTIAL.json) |
| Dec 21–23 | Of those, runs where a private account signed in and read its balance | 37 of 37 | [runs](evidence/runs/2026-12-23T09-20-32Z-near-health-PARTIAL.json) |
| Dec 22 | The NEAR and Zcash half alone, no pool and no wait: ZEC 1Click delivered after a hold on NEAR's private shard | 0.01028171 ZEC | [BNB in](https://bscscan.com/tx/0x3722a919a79f72c2f4231e5ccd94dbdef07d366b53f3b7360fb41adfe553e276) · [Zcash out](https://blockchair.com/zcash/transaction/808acd4ee0998d45bc4f22b2ce281936e67c3cfae55c27e0a2056e0546e06d68) · [record](evidence/chain/zcash-shielded-payout.json) |
| Dec 22 | Baseline, the same swap without the pool: wallets it traces to | 1 | [BscScan](https://bscscan.com/tx/0x3722a919a79f72c2f4231e5ccd94dbdef07d366b53f3b7360fb41adfe553e276) · [record](evidence/chain/bsc-direct-swap.json) |
| Dec 22 | A second, throwaway test deposit through the live app, still waiting: BNB deposits already in the pool | 116 | [BscScan](https://bscscan.com/tx/0xbec85837c5ff06f4525b6e53ca98db7df14cc74a413b0ad6c0c7aaced43d4334) · [record](evidence/chain/bsc-pool-deposit.json) |
| Dec 23 | Unit tests passing | 1,319 in 49 files | [run](evidence/runs/2026-12-23T08-31-unit-PASS.json) |
| Dec 17–22 | Failed live runs kept, never deleted | 3 | [runs](evidence/runs/) |

<!-- results:end -->
<!-- prettier-ignore-end -->

## How it works

**Bridge out (BNB → shielded ZEC)**

1. Your wallet deposits BNB into the pool (public).
2. The ASP reviews the deposit.
3. The anonymity wait holds the note until **5 later deposits and 24 hours** have passed, counted from the ASP's public event snapshot.
4. A fresh one-time BSC key is made in the browser. The 0xbow relayer withdraws the note to it; your wallet signs nothing on-chain.
5. 1Click quotes BNB → ZEC for what arrived (refunds go back to the one-time address) and the one-time key forwards the BNB to the quote's deposit address.
6. 1Click pays ZEC straight to your shielded address.

**Optional: hold on NEAR's private shard** (on at underpass.linoxbt.tech; `NEXT_PUBLIC_ENABLE_HOLD=true` in a build)

- Instead of paying Zcash at once, the swap pays ZEC into a Confidential Intents account owned by the one-time key's EVM address.
- After a random 2–12 h wait, 1Click quotes a payout from that account to your shielded address and builds the intent that funds it. The browser checks the intent moves at most the held ZEC, only to that quote, on `intents.far`, then the one-time key signs it (ERC-191) and 1Click executes it. A refunded payout stays in the account and is retried.
- Before paying out, the one-time key signs 1Click in with an empty intent, which moves nothing, and the app reads the account's real ZEC balance. It pays out what is there, not what the swap reported, so a refunded or half-finished payout is neither paid twice nor stuck on a stale amount. If the balance can't be read, it falls back to the swap's amount.

**Bridge in (shielded ZEC → a private BNB pool note)**

1. 1Click quotes ZEC → exactly the BNB to deposit plus a little gas, paid to a fresh one-time BSC address (`EXACT_OUTPUT`).
2. NoirWallet pays the quote from its shielded balance. The app records the request before the wallet opens, so if the page reloads mid-payment it looks for the ZEC at 1Click instead of offering to pay again. A payment it didn't see, made before a reload or from another wallet, is picked up the same way.
3. The one-time key derives a one-time Privacy Pools account and deposits the BNB into the pool. If gas has risen since the quote, it deposits slightly less rather than fail, and never less than the pool minimum.
4. After the ASP approves it, **Private exit** has the relayer withdraw the note to any address you name, once the same anonymity wait is over.

**Pay people (one shielded payment, several exact payouts)**

1. 1Click quotes each person's exact payout (`EXACT_OUTPUT`, BNB or USDT on BNB Chain) from a Confidential Intents account owned by a fresh one-time key, and the app adds 3% for the rate to move.
2. NoirWallet pays that sum once, from the shielded balance, into the account on NEAR's private shard.
3. For each person, the one-time key signs one intent that funds their payout; the browser checks the intent moves at most the held ZEC, only to that quote. Each person is paid by a 1Click solver, so none sees the payer or the others.
4. Leftover ZEC goes back to the payer's shielded address.

A pasted pay link is an invoice: it fills a row with the freelancer's one-time address and the exact BNB it asks for, and their own Underpass puts that BNB into the pool as their note. An invoice already paid is refused, and one paid by someone else before its turn is skipped.

**Pocket (ZEC kept on NEAR's private shard, spent later)**

1. NoirWallet pays once, from the shielded balance, into a Confidential Intents account owned by a fresh one-time key.
2. The ZEC stays there. The Pocket shows the balance, read from the account, and how long it has been held.
3. Each spend is one intent signed by that key: an exact payout in BNB or USDT to a BNB Chain address, an exact amount of ZEC to a shielded address, or BNB to a new pay link of the user's own, which their device deposits into the pool as a fresh note.
4. **Empty to Zcash** sends what is left back to the shielded address it was filled from.

**Pay link (someone else pays the ZEC)**

1. The receiver's browser makes the one-time key and keeps it in the vault. The link names only that key's address and the BNB it must get, after the `#`, so it never reaches a server.
2. The payer opens the link with no Underpass account. Their browser quotes ZEC → exactly that BNB to that address, refunds to the payer's own Zcash address, and NoirWallet pays it with one approval. The page refuses a link whose address has already received BNB, and records the request before the wallet opens, as above.
3. When the BNB lands, the receiver's device deposits it into the pool from a one-time pool account, as in a bridge in. The payer never sees where the note goes after.

**Pool deposits survive a crash.** Before a deposit is sent, the prepared note (including its deposit secret) is saved in the vault under `deposit/<transfer id>`, and the deposit is prepared only once per transfer. The deposit secret is what lets you ragequit a deposit the ASP rejects, and the pool's own note discovery can't recover it: it's encrypted to the ASP, not to you. So whenever notes are rediscovered, Underpass puts the saved secret back on the note. A bridge-out deposit you decline in your wallet is discarded; one stuck in "draft" can be checked against the ASP snapshot or discarded from its transfer page.

**Relayed withdrawals are sized and checked.** The relayer adds its fee on top of what the recipient gets, so spending a whole note asks for the note minus the fee (10 bps plus gas: 0.000081 BNB on a 0.02 BNB note on Dec 18, 2026, leaving about 81 gwei of change in the pool). Before relaying, Underpass checks the signed quote pays the right address, fits in the note, charges at most 3%, and has time left: fee commitments expire after about 60 seconds, so a slow 1Click quote or proof means quoting again. Private exit refuses a note whose deposit isn't in the ASP snapshot yet, and records the exit before relaying so a reload can't mistake it for an error. It refuses recipients with a public tie to the deposit (this browser's one-time addresses, the pool's contracts, the zero address) and contracts that may not accept BNB, and flags your connected wallet. A relay that errors without saying whether it went out gets 10 minutes to land before the exit can be tried again; a reverted one can be retried at once.

**Payouts can only land shielded.** A unified address can carry a transparent receiver next to its shielded ones, and a sender may pay any of them. So before quoting, Underpass decodes the user's address (ZIP 316, `packages/core/src/zcash-ua.ts`), drops its transparent receivers and pays the result: the same wallet owns the Sapling and Orchard receivers, so it still sees the ZEC. Transparent addresses are refused outright. The codec passes the ZIP 316 test vectors, and its output matches the shielded-only address Zcash's `zcash_keys` library makes for the same account. 1Click quoted a payout to such a stripped address on Dec 18, 2026. Bridge-in refunds use the same shielded-only address and fall back to NoirWallet's transparent address only if 1Click refuses it.

**Proofs run in a Web Worker.** Groth16 proving for deposits and withdrawals runs in `public/prover.worker.js`, built from `apps/web/src/lib/prover/prove.worker.ts` by `scripts/build-worker.mjs`, so the page stays responsive. Browsers without workers fall back to proving on the main thread.

Every transfer is a state machine (`packages/core/src/machine.ts`) persisted in an encrypted IndexedDB vault, so a reload resumes where it stopped. Each transfer page has a **privacy receipt** listing each public event the transfer has left so far and what an observer could pair it with. Events that haven't happened aren't listed, and the receipt says so in plain words when a step weakened the result: a ragequit, which is public, or an exit forced before the wait's 5 later deposits.

## Threat model

| Hidden                                                | Public                                                              |
| ----------------------------------------------------- | ------------------------------------------------------------------- |
| Which BSC wallet funds which Zcash wallet             | That your wallet deposited into Privacy Pools                       |
| Your Zcash balance and history                        | The relayer's withdrawal and the 1Click deposit and payout          |
| The swap's details on NEAR (confidential intents)     | Amounts on BNB Chain                                                |
| Which wallet owns a bridge-in note (one-time account) | Your IP address, to the RPC, ASP, relayer, 1Click and the site host |

What each service sees, beyond what is public:

- **1Click**, and Underpass's `/api/1click` proxy on the way, see which one-time BSC address paid which Zcash address (bridge out), or which Zcash payment funded which one-time address (bridge in).
- **The 0xbow relayer** sees the withdrawal's recipient and your IP address, not who deposited.
- **The ASP** sees deposits, which are public anyway, and reviews them.
- **The BSC RPC and the site host** (Netlify) see your IP address and which pages and addresses your browser asks about.
- **The notification service** (only if you turn notifications on) sees that a device subscribed, when, from which IP address, and its push address. It sends every device the same public pool tick, so it never learns which deposit is yours.

Residual risks:

- **Timing and amount on a quiet pool.** The BNB pool took 32 deposits in the 30 days to Dec 23, 2026, about 1 a day, so the wait for 5 later deposits takes 3 to 5 days. A forced early exit is allowed but warned against, and its receipt says so.
- **The relayer withdrawal pairs with the 1Click payout** by timing. Neither names you; the pool is what breaks the link.
- **1Click calls go through `/api/1click`.** The function adds the partner key (`ONE_CLICK_API_KEY`, set in Netlify with the Functions scope) so the key never reaches browsers. It forwards only the endpoints the app uses and logs nothing, but it sees what 1Click sees.
- **Every 1Click quote is checked before funds move.** It must carry 1Click's ed25519 signature (key pinned in the SDK) and echo the exact request: assets, amount, recipient, refund address, slippage and confidentiality. A quote that fails either check is refused and nothing is sent. This proves the quote came from 1Click for this transfer; it can't prove 1Click itself will honour it.
- **Notification watches on the device.** With notifications on, the browser keeps each waiting deposit's time outside the vault, so the service worker can read it while the vault is locked. Someone with the device could match those times to the public deposits and find the depositing wallet. A watch is removed once its transfer leaves the waiting step.
- **Browser storage.** One-time keys live only in this browser's vault, encrypted with a key derived from the BSC wallet's signature. Clearing site data loses them, and with them any funds they hold, unless you downloaded an encrypted backup from Settings; the backup opens only with the same wallet. Smart-contract and MPC wallets that sign the same message differently each time can't reopen the vault, and the app says so instead of showing an empty history.
- **Recovering refunds.** If 1Click refunds a bridge out, or a bridge-in note is ragequit, the BNB lands on the transfer's one-time address. The transfer page asks for an address and sweeps it there. Sending it to the wallet you bridged from links the two publicly, so pick a fresh one.
- **One tab at a time per transfer.** Each transfer runs under a browser lock, so a second tab waits instead of making its own one-time key. Transfers from a one-time key are signed and saved before they're sent, so a reload or crash re-sends the same bytes rather than signing a second transfer.
- **Finishing needs the user.** Privacy Pools only accepts a withdrawal proof against the ASP's latest root, so the proof can't be made ahead of time, and any server that finished a bridge unattended would hold the keys. Underpass keeps keys in the browser and sends a push notification when the bridge is ready instead; the user taps it, unlocks, and the last step takes a few minutes.
- **The private-shard hold has run once with funds, briefly.** On Dec 22 the one-time key's signed release paid 0.01028171 shielded ZEC out of the private shard, after under a minute rather than the app's 2–12 hours. It is on at underpass.linoxbt.tech; a build of this repo has it off unless `NEXT_PUBLIC_ENABLE_HOLD=true`.

## Sponsor primitives

Why each sponsor is load-bearing:

- **Privacy Pools v2 (0xbow) on BNB Chain** breaks the link. The withdrawal proves it spends one of the pool's deposits without saying which, and it must prove its deposit is in the ASP's approved set. Without it, the baseline holds: a direct swap traces to 1 wallet.
- **NEAR Intents 1Click** carries the money across chains with `confidentiality: "advanced"`, so the swap's details are not on NEAR's public chain, and its private shard can hold the ZEC for 2–12 hours before payout. Without it there is no cross-chain step that keeps the link broken.
- **Zcash's shielded pool** receives the payout, so the recipient never appears on chain. Underpass pays shielded receivers only and refuses transparent addresses.

No Underpass server holds keys or funds. The app is a static site and everything signs in the browser. A few small Netlify functions sit beside it: ready notifications (optional), a 1Click proxy that adds the partner key server-side, a LI.FI proxy for USDT exit quotes, and a cached pool-stats endpoint.

## Contracts and services

All on mainnet. Everything network-specific lives in `packages/core/src/network.ts`.

| What                       | Address or endpoint                                              |
| -------------------------- | ---------------------------------------------------------------- |
| Privacy Pools Entrypoint   | `0xca1e072236D231130059eeA6Bfceb7F4e9a1F0C3` (BNB Chain)         |
| Privacy Pools PoolVault    | `0x0Eb42804BF897662aF851370eaeAdcDBEC1b97ed`                     |
| Privacy Pools Keystore     | `0x6E463391c79b7e1A88eF26E0B023f9A6C9938a71`                     |
| Privacy Pools Relay        | `0x01a8Fa4dbb60187aD8d3c3d08E7Fb8C14198A461`                     |
| Privacy Pools RelaySwaps   | `0xd0395c08DD8eA7671a7A65bDca8E473e8E8260a8`                     |
| Privacy Pools router       | `0x9929Ad2Edc2E0B5D59C3f5b2910812D0c8b84E16`                     |
| ASP registry               | `0x259C0BEa1d783c202509BD3b2688d23b8AEf58B0`                     |
| Access router              | `0x40a6bC296D87f71Ab31Ca3Bfb50513441fBD5160`                     |
| ASP (0xbow)                | `https://api-v2.0xbow.io`                                        |
| Relayer (0xbow)            | `https://relayer-v2-prod-149184580131.us-east1.run.app`          |
| NEAR Intents 1Click        | `https://1click.chaindefuser.com`, `confidentiality: "advanced"` |
| Confidential Intents shard | verifier `intents.far` (optional hold)                           |
| Zcash                      | Shielded unified addresses (Sapling and Orchard receivers only)  |
| Ready notifications        | `/api/push/*` Netlify Functions in `apps/push`, Web Push (VAPID) |

The Privacy Pools v2 SDK features used: account keys derived from a wallet signature, keystore registration, native BNB deposits with the deposit secret kept locally, ASP status and note discovery, relayer fee quotes, relayed withdrawals with Groth16 proofs, and ragequit.

## NoirWallet integration

Underpass talks to NoirWallet through `@rhea-finance/zcash-wallet-adapter` (pinned at 0.2.12).

1. **Provider.** `apps/web/src/lib/zcash.tsx` creates a `NoirZcashWalletAdapter` for the build's Zcash network and wraps the app in the adapter's `WalletProvider` (`apps/web/src/app/providers.tsx`). On mainnet with `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` set, it also registers `WalletConnectZcashWalletAdapter`, so the NoirWallet phone app can connect by QR code. Adapters are created only in the browser, since the extension injects `window.noirwallet`.
2. **Connect.** With one transport, `connect("noir-zcash-wallet")` asks the extension for its accounts. With two, the adapter's `WalletSelectorModal` lets you pick the extension or the QR code. The header shows the shielded address with a menu to copy it or disconnect (`apps/web/src/components/app/wallets.tsx`), and the Bridge card shows the wallet's shielded balance from `getBalance()`.
3. **Bridge out.** The connected wallet's `shieldedAddress` is the default recipient. Before quoting, `shieldedPayoutAddress` (`packages/core/src/zcash-ua.ts`) drops any transparent receiver, so the payout can only land shielded.
4. **Bridge in.** `signAndSendTransaction({ to, amount, fundingSource: "shielded" })` pays the 1Click quote from the shielded balance (`apps/web/src/lib/flows/in.ts`). The request is saved first, so a reload while the wallet is open can't lead to paying twice.

To try it: install NoirWallet, open the app, and choose **Connect NoirWallet** in the header or on the Bridge page.

## Pages

The landing page (`/`) stands alone. The app (`/app/*`) has a hamburger menu with: Bridge, Pay, Activity, Trace and Settings. Pay holds Pay people and invoices. The Pocket is a choice on Bridge's From Zcash side, since it moves your own money. Private exit opens from Activity, and Pool, Privacy and Status are sections of Trace. A transfer's progress and receipt live at `/app/transfer?id=…`.

The landing page takes its direction from the Minta template on the Framer marketplace: a near-black page, a single beam of light through an underpass arch, large display type, mono labels in small pills, grain, and sections that rise into view as you scroll. Everything is rebuilt from scratch; no Minta or Framer assets are used. The app pages are terse on purpose: a bridge card, a timeline, a receipt and the transfer's links. The logo is original: an arch crossing from violet (public BNB Chain) to teal (shielded Zcash) over its own faint reflection, which together read as the U of Underpass.

## Repository layout

| Path            | What it holds                                                                                                                                            |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/web`      | Next.js app, exported as static files. wagmi, viem and RainbowKit for BNB Chain; the Privacy Pools v2 SDK, the 1Click SDK and the NoirWallet adapter.    |
| `packages/core` | Network config, env schema, the transfer state machine, the anonymity wait and 1Click quote bodies. No UI.                                               |
| `apps/push`     | Netlify Functions for ready notifications: the VAPID public key, subscribe and unsubscribe, and a scheduled pool tick every 15 minutes.                  |
| `evidence`      | `claims.json`, the frozen receipt set, chain records, the baseline and every run, failures included. `pnpm verify` checks them.                          |
| `tests`         | The tests: `unit/run.mjs`, `browser/judge-path.cjs` (live site, desktop and phone), `deploy/live.mjs`, `chain/fork-deposit-ragequit.cjs` (mainnet fork). |
| `packages/live` | Live checks against BNB Chain, Privacy Pools, NEAR Intents and Zcash; the mainnet evidence run; the refusal runner.                                      |

## Run it yourself

Requires Node 22.12 or newer and pnpm 10.

```bash
corepack enable
```

```bash
pnpm install
```

```bash
cp .env.example apps/web/.env.local
```

```bash
pnpm dev
```

The app runs with every setting blank, using browser wallets only. Each setting in `.env.example` says what it unlocks. They are all public: they end up in the browser bundle.

Two BNB Chain RPCs keep your wallet and its one-time addresses apart. `NEXT_PUBLIC_BSC_RPC_URL` serves the one-time addresses and the public pool reads; it defaults to publicnode. `NEXT_PUBLIC_BSC_WALLET_RPC_URL` serves your own wallet; it defaults to BNB's dataseed for the wallet connection. Your own pool account also needs event queries over 10,000-block windows, which dataseed and the free tiers of other public RPCs refuse, so without your own wallet RPC it falls back to the first RPC. For the full split, set `NEXT_PUBLIC_BSC_WALLET_RPC_URL` to a provider of your own that allows `eth_getLogs`. Both must be `https`. Public RPCs refuse requests now and then (rate limits, and dataseed answers 403 at random), so every request is retried with backoff. Wallet reads then try dRPC, another wallet-side provider; they never fall back to the read RPC, and one-time traffic never leaves it (`apps/web/src/lib/rpc.ts`).

`netlify.toml` sets the security headers: a Content Security Policy (scripts only from the site itself, network requests only to the hosts the app uses, no framing, no plugins), HSTS, `nosniff` and `no-referrer`. A build with a custom RPC must add its host to `connect-src`. The policy keeps `'unsafe-inline'` for scripts because Next's static export inlines its boot scripts; `'wasm-unsafe-eval'` is there for the in-browser prover.

## Networks

Each build serves one network, chosen by `NEXT_PUBLIC_NETWORK`. It defaults to `testnet`, so a build that forgets the setting can't move real funds. Set `mainnet` for production.

| Part                          | Mainnet                  | Testnet                  |
| ----------------------------- | ------------------------ | ------------------------ |
| BNB Chain                     | Chain 56                 | Chain 97                 |
| Privacy Pools v2              | 0xbow's BNB deployment   | None confirmed yet       |
| NEAR Intents 1Click           | Yes                      | None confirmed           |
| Zcash                         | Mainnet (`t1` addresses) | Testnet (`tm` addresses) |
| NoirWallet over WalletConnect | Yes                      | No (mainnet-only)        |

**Testnet can't bridge.** Privacy Pools has no BNB testnet deployment and 1Click serves no testnet chains, so a testnet build only exercises wallet connection, the vault and NoirWallet on Zcash testnet; the Bridge button says "Mainnet only". Every bridge test in this repo either runs against simulated services or on mainnet with real, small amounts. Testnet entries stay empty until a live check confirms them. The app then disables the step and says why, rather than calling a guessed address. Everything network-specific lives in `packages/core/src/network.ts`.

## Checks

```bash
pnpm check
```

Repository hygiene, formatting, typecheck, lint, tests, the offline evidence checks, the refusal set and the static build, the same as CI.

```bash
pnpm check:repo
```

Fails on a file named like a working note, a tracked `.env`, anything shaped like a key or token, attribution text, wording about the process instead of the product, or a commit not made by the owner. `bash scripts/check-repo.sh install` runs it as the pre-commit and commit-msg hooks.

```bash
pnpm verify
```

Rechecks every VERIFIED claim in `evidence/claims.json` from BNB Chain, the ASP snapshot, NearBlocks and Blockchair, and checks that this README's results block is exactly what the claims render to. `--offline` skips the network checks.

```bash
pnpm refusals
```

Runs the frozen set of bad inputs (`evidence/frozen/refusals.json`) through the app's own checks: transparent Zcash addresses, tampered 1Click quotes, payout intents, relayer quotes and exit addresses. `--without-signature` runs it again with 1Click's signature check off, to show which tampered quotes only the signature stops.

```bash
pnpm readme
```

Rewrites the results block of this README from `evidence/claims.json`. Nobody edits it by hand.

The tests write a record to `evidence/runs/` each time, pass or fail:

```bash
node tests/unit/run.mjs
```

```bash
node tests/deploy/live.mjs
```

```bash
node tests/browser/judge-path.cjs
```

```bash
node tests/chain/fork-deposit-ragequit.cjs
```

The chain test needs a local fork running first: `anvil --fork-url https://bsc-rpc.publicnode.com --port 8545`.

## License

MIT. See [LICENSE](LICENSE).

Dependency notes: the 1Click SDK is MIT, but some of its runtime dependencies are GPL-3.0, which applies to a distributed bundle. The NoirWallet adapter (`@rhea-finance/zcash-wallet-adapter`) has no license yet; its maintainers list it as pending.
