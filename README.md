# Underpass

**Earn it where everyone looks. Keep it where no one can. Spend it without a trail.**

Get paid in BNB and hold it as shielded Zcash, with no link on chain to that wallet.

For a freelancer paid in BNB who doesn't want that wallet to become their Zcash balance. The Dec 18 run below is the owner of Underpass moving their own BNB earnings into shielded ZEC.

**Live app:** [underpass.linoxbt.tech](https://underpass.linoxbt.tech) · **Video:** [demo, 2:49](https://youtu.be/_NFZiRZFoWE) · **Code:** [github.com/linoxbt/Underpass](https://github.com/linoxbt/Underpass) · **Verify:** [what `pnpm verify` checks, and its output](evidence/verify.md) · **Trace it yourself:** [underpass.linoxbt.tech/app/trace](https://underpass.linoxbt.tech/app/trace) · **Find who paid:** [underpass.linoxbt.tech/replay](https://underpass.linoxbt.tech/replay)

## What it has done

<!-- prettier-ignore-start -->
<!-- proof:start (written by scripts/fill-readme.mjs from evidence/claims.json; do not edit by hand) -->

**On Dec 23, 2026 one approval in NoirWallet spent shielded ZEC into a Pocket on NEAR's private shard. 62 minutes later it paid three people on BNB Chain exactly 1.00, 2.00 and 3.00 USDT. The Zcash payment has 0 transparent inputs, so no Zcash explorer names who paid. Before that, on Dec 18, 0.02 BNB left a public wallet and arrived on Dec 22 as 0.01415297 ZEC shielded, through 3 addresses, none of them that wallet.**

| Date | Result | Value | Proof |
| --- | --- | --- | --- |
| Dec 23 | Spent from shielded ZEC with one NoirWallet approval, held on NEAR's private shard, then paid to three people on BNB Chain in a browser on the live site: USDT each received | 1.00, 2.00, 3.00 | [Zcash payment](https://blockchair.com/zcash/transaction/143ef9444e042c359d12637469abd510e8adc07f95971c6255e255960713a8b0) · [payout 1](https://bscscan.com/tx/0x146ca686bf20354217d6110d23d7286f109ee1d2f82dae5db0ebb0a757d383ae) · [payout 2](https://bscscan.com/tx/0xd38e34089c2bfbc4d122e3c4c3c316f40ed4b2c47c2f625de808d947f93d6f07) · [payout 3](https://bscscan.com/tx/0x6145b4ff12d89bf20b276838a894c364c1c3ce013226b8c66c3f293384fdd7b7) · [record](evidence/chain/pay-people/payouts.json) |
| Dec 23 | Transparent inputs of that Zcash payment, which an explorer would show as the payer | 0: paid from the shielded pool | [Zcash transaction](https://blockchair.com/zcash/transaction/143ef9444e042c359d12637469abd510e8adc07f95971c6255e255960713a8b0) · [screens](evidence/chain/browser-2026-12-23/screens/) |
| Dec 23 | Minutes the ZEC sat on NEAR's private shard before the first payout | 62 | [trace it yourself](https://underpass.linoxbt.tech/app/trace#transactions) |
| Dec 23 | After its hold on NEAR's private shard, ZEC the emptied Pocket sent back to shielded Zcash, recorded from 1Click's status | 0.00596277 ZEC | [Zcash transaction](https://blockchair.com/zcash/transaction/e82ebb5ae2d4e62e365e2322d285689e8430a6283fb8f404530e778d08867399) · [record](evidence/chain/browser-2026-12-23/5-pocket-empty.json) |
| Dec 18–22 | A Keep in Zcash transfer in the live app, BNB Chain → Privacy Pools v2 → confidential NEAR Intents swap → shielded ZEC: addresses on its payout path that are the depositing wallet | 0 of 3 | [deposit](https://bscscan.com/tx/0x1ecccc99425616b85eb2e58d30971480466c515eb0c6eb7bd4938541943c4167) · [withdrawal](https://bscscan.com/tx/0x7d933903f458d7a06fa86aa49fec210bf98fa5b884f6b99eeeadf06ff24120f7) · [forward](https://bscscan.com/tx/0x4b03f18e1cdaec8bd43ad30aefdde7209f3dc8e9063c769cd2508efda0dfb29c) · [record](evidence/runs/bridge-out.json) |
| Dec 22 | Shielded ZEC 1Click delivered for its 0.02 BNB, with confidentiality `advanced` | 0.01415297 ZEC | [Zcash transaction](https://blockchair.com/zcash/transaction/53ee577edf2fa915d4fbfb41775ada67549f0770a33c9f0792bf65638d8ac644) · [NEAR transaction](https://nearblocks.io/txns/4z4GYA4atQsViNv1EFwurmZcyWcNgHFSwQkMngGBY3eF) |
| Dec 22 | Baseline: the same swap without the pool, wallets it traces to | 1 | [BscScan](https://bscscan.com/tx/0x3722a919a79f72c2f4231e5ccd94dbdef07d366b53f3b7360fb41adfe553e276) · [observer baseline](evidence/baseline/observer.md) |
| Dec 18–22 | The limit on that privacy: deposits of exactly 0.02 BNB the withdrawal could have spent, its own included, in a pool that takes about 1 BNB deposit a day | 29 same size; 32 deposits in 30 days | [trace it yourself](https://underpass.linoxbt.tech/app/trace) |

Each row is a VERIFIED claim in [the claims file](evidence/claims.json); every checked result is [after Limits](#every-checked-result).

<!-- proof:end -->
<!-- prettier-ignore-end -->

## 4 clicks for judges

No install, no key, no wallet.

1. **The shielded payment.** [Zcash transaction 143ef944…](https://blockchair.com/zcash/transaction/143ef9444e042c359d12637469abd510e8adc07f95971c6255e255960713a8b0): NoirWallet pays 1Click's deposit address from the shielded pool on Dec 23. It has no transparent input, so no Zcash explorer shows who paid.
2. **What landed on BNB Chain.** [BNB Chain transaction 0x146ca6…](https://bscscan.com/tx/0x146ca686bf20354217d6110d23d7286f109ee1d2f82dae5db0ebb0a757d383ae): NEAR Intents' contract pays a person exact USDT <!--n:claims.pocket_wait_minutes.value-->62<!--/n--> minutes later. The other two payments are in [the record](evidence/chain/pay-people/payouts.json).
3. **The other direction.** [Zcash transaction 53ee577e…](https://blockchair.com/zcash/transaction/53ee577edf2fa915d4fbfb41775ada67549f0770a33c9f0792bf65638d8ac644): BNB that entered Privacy Pools v2 from a public wallet on Dec 18 arrives as shielded ZEC on Dec 22. Zcash explorers don't show the recipient; the swap's intent on NEAR does (see Limits).
4. **Try to link them.** [Find who paid](https://underpass.linoxbt.tech/replay) walks through this payment and checks any address you paste against its public records. [Trace](https://underpass.linoxbt.tech/app/trace#transactions) traces the Dec 18 Keep in Zcash transfer from public data only.

## Limits

- **No second person has used Underpass yet.** The three payees are the owner's own throwaway test accounts, and their USDT goes back to the owner.
- **The Dec 18 Keep in Zcash transfer is public on purpose.** It is the owner's own wallet; a user's transfer has no such page.
- **Where a withdrawal went is public.** NearBlocks shows, inside the swap's intent on NEAR, which Zcash address it paid. So the Zcash address the Dec 18 Keep in Zcash transfer paid is public, tied to the owner's wallet by this repo. The pool hides which deposit funded a withdrawal, not where the withdrawal went.
- **0xbow sees your IP at both ends.** It runs the ASP and the relayer, so it can match the IP that checks a deposit's approval with the IP that relays its withdrawal. Withdraw from another network (a VPN or Tor) to stop that.
- **1Click can tie Bring back and the Pocket to their other side.** The hold hides the timing on chain, but 1Click's status for the Zcash payment names the BNB address or private account it paid. 1Click shows it to callers with a partner key, not to the public (checked Dec 25). It also names the Zcash refund address the payer gave, so a Pocket fill, a Bring back and a Pocket emptied back to Zcash from the same wallet are tied together.
- **The Pocket's payouts are tied to it by 1Click, not by the chain.** The three USDT payments come from NEAR Intents' contract; that they were the Pocket's rests on the run record, which was read from 1Click's status.
- **Some results rest on 1Click's word.** 1Click stopped showing a confidential swap's status without a partner key, so what it reported is kept in [the records](evidence/chain) and can't be asked again in public. The chain transactions beside them still can.
- **NoirWallet's Shield leaves a timing trail.** The test wallet shielded its ZEC minutes before the two payments, so the transparent address that shielded is a likely payer.
- **The crowd is a count, not proof of anonymity.** <!--n:claims.bridge_out_candidates.value-->72<!--/n--> earlier deposits could have funded the withdrawal, <!--n:claims.bridge_out_same_size.value-->29<!--/n--> of them the same size, after leaving out the <!--n:claims.bridge_out_exited.value-->47<!--/n--> that ragequits name. Matching amounts and timing leaves fewer, and the counts include the owner's own deposits: this transfer's and the Dec 22 test deposit. From the deposit's side the crowd is smaller: [Trace](https://underpass.linoxbt.tech/app/trace#transactions) counts only the later withdrawals it could have paid for.
- **The pool is quiet:** <!--n:claims.pool_deposits_30d.value-->32<!--/n--> deposits in 30 days. Keep starts on the Standard wait, <!--n:code.standardDeposits-->1<!--/n--> later deposit and <!--n:code.standardHours-->6<!--/n--> hours, which is faster and leaves fewer people to hide among. The Full wait, <!--n:code.laterDeposits-->5<!--/n--> deposits and <!--n:code.waitHours-->24<!--/n--> hours, takes days.
- **The Dec 22 run skipped the pool and the wait.** It shows the NEAR and Zcash half only. Its run record, which is never edited, still names its 1Click deposit addresses, and 1Click's status for them, now shown only with a partner key, names the Zcash address it paid.
- **The Bring back transfer (ZEC → BNB) is in the pool but not withdrawn.** Its BNB reached Privacy Pools after <!--n:claims.browser_hold_in_minutes.unit#1-->6<!--/n--> h <!--n:claims.browser_hold_in_minutes.unit#2-->54<!--/n--> min on NEAR's private shard; it now waits for <!--n:code.laterDeposits-->5<!--/n--> later deposits and <!--n:code.waitHours-->24<!--/n--> hours.
- **The largest group paid is three.** They were paid minutes apart, close enough to guess one payer. Lists of up to <!--n:code.maxPayees-->20<!--/n--> have not run with real funds; the random wait between people has run once, with two.
- **Confidentiality is 1Click's word.** Its status reports `advanced`; its signature doesn't cover that field.
- **USDT has run only as a payout,** and Withdraw is unit-tested but not run with real funds.
- **Not audited.** It has no contracts of its own and uses the official Privacy Pools v2 contracts.

<!-- prettier-ignore-start -->
<!-- unverified:start (written by scripts/fill-readme.mjs from evidence/claims.json; do not edit by hand) -->
- **Not shown yet:** a payment in USDT on BNB Chain, instead of BNB, is kept in shielded Zcash: it is built and unit-tested; no funded run has paid in with USDT.
- **Not shown yet:** a Keep in Zcash transfer leaves the pool on the Standard wait: one later deposit and 6 hours: it is built and unit-tested; no funded transfer has used it yet.
- **Not shown yet:** one deposit is kept in parts, each withdrawn at its own time to shielded Zcash: a deposit to be split in two entered the pool on Dec 25 and is waiting; no part has been withdrawn.
<!-- unverified:end -->
<!-- prettier-ignore-end -->

The full list is in [docs/limits.md](docs/limits.md).

## For the judges

Start here, one line per track:

- **Privacy Pools:** [replay the Dec 18–22 transfer](https://underpass.linoxbt.tech/app/trace#replay), then [what a quick withdrawal gives away](https://underpass.linoxbt.tech/app/trace#timing). Both read public data, no wallet.
- **Zcash × NoirWallet:** [the shielded payment with 0 transparent inputs](https://blockchair.com/zcash/transaction/143ef9444e042c359d12637469abd510e8adc07f95971c6255e255960713a8b0), then the three USDT payouts in the table below.
- **NEAR Intents:** [the confidential swap](https://nearblocks.io/txns/4z4GYA4atQsViNv1EFwurmZcyWcNgHFSwQkMngGBY3eF), then [the status page](https://underpass.linoxbt.tech/app/trace#status).

| Track · criterion                                                                     | Link                                                                                                                                                                                                | Function                                                                                                                                                                                                                        | Number                                                                                                                                                                                                                                             |
| ------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Privacy Pools** · real-world usefulness (30%)                                       | [the Dec 18 deposit](https://bscscan.com/tx/0x1ecccc99425616b85eb2e58d30971480466c515eb0c6eb7bd4938541943c4167)                                                                                     | `advanceBridgeOut` in `apps/web/src/lib/flows/out.ts`                                                                                                                                                                           | <!--n:claims.bridge_out_unlinked.value-->0<!--/n--> of <!--n:claims.bridge_out_unlinked.unit#1-->3<!--/n--> payout addresses are the depositing wallet                                                                                             |
| **Privacy Pools** · use of v2 features (25%)                                          | [the relayed withdrawal](https://bscscan.com/tx/0x7d933903f458d7a06fa86aa49fec210bf98fa5b884f6b99eeeadf06ff24120f7)                                                                                 | `openPool` in `apps/web/src/lib/pools.ts`; deposit, relayed withdrawal and ragequit in `apps/web/src/lib/flows/out.ts`                                                                                                          | <!--n:claims.bridge_out_deposits_between.value-->7<!--/n--> deposits between deposit and withdrawal                                                                                                                                                |
| **Privacy Pools** · user experience (20%)                                             | [Keep page](https://underpass.linoxbt.tech/app/keep)                                                                                                                                                | `applyEvent` in `packages/core/src/machine.ts`, the state machine resumed across reloads                                                                                                                                        | <!--n:derived.browserPassed-->14<!--/n--> of <!--n:derived.browserTotal-->14<!--/n--> browser checks on phone and desktop, against the live site                                                                                                   |
| **Privacy Pools** · privacy design (15%)                                              | [trace page](https://underpass.linoxbt.tech/app/trace), [timing panel](https://underpass.linoxbt.tech/app/trace#timing), [observer baseline](evidence/baseline/observer.md)                         | `evaluateGate` in `packages/core/src/gate.ts`; `timingExposure` in `packages/core/src/timing.ts`                                                                                                                                | <!--n:claims.bridge_out_candidates.value-->72<!--/n--> funders, <!--n:claims.bridge_out_same_size.value-->29<!--/n--> of the same size; <!--n:claims.baseline_sender_candidates.value-->1<!--/n--> sender without the pool                         |
| **Privacy Pools** · technical execution (10%)                                         | [live app](https://underpass.linoxbt.tech)                                                                                                                                                          | `pnpm verify` in `scripts/verify.mjs`                                                                                                                                                                                           | <!--n:derived.public-->43<!--/n--> results rechecked from public data, <!--n:derived.files-->12<!--/n--> from recorded runs in this repo                                                                                                           |
| **NEAR Intents** · originality (no weight published)                                  | [the confidential swap](https://nearblocks.io/txns/4z4GYA4atQsViNv1EFwurmZcyWcNgHFSwQkMngGBY3eF)                                                                                                    | `confidentialAccountId` and `checkPayoutIntent` in `packages/core/src/hold.ts`: the private-shard hold and its signed release                                                                                                   | confidentiality `advanced`, from 1Click's own status                                                                                                                                                                                               |
| **NEAR Intents** · Real-world applicability (no weight published)                     | [the Keep transfer's swap on NEAR](https://nearblocks.io/txns/4z4GYA4atQsViNv1EFwurmZcyWcNgHFSwQkMngGBY3eF): a freelancer's BNB pay crossing to Zcash without the swap's two sides printed together | `bridgeOutQuote` in `packages/core/src/oneclick.ts`, which sets `DEFAULT_CONFIDENTIALITY` (`advanced`, in `packages/core/src/intents.ts`)                                                                                       | <!--n:claims.bridge_out_forward.unit#1-->0.0199169<!--/n--> BNB in, <!--n:claims.bridge_out_delivered.unit#1-->0.01415297<!--/n--> ZEC out, confidentiality <!--n:claims.bridge_out_confidential.value-->advanced<!--/n--> from 1Click's status    |
| **NEAR Intents** · production readiness (no weight published)                         | [status page](https://underpass.linoxbt.tech/app/trace#status)                                                                                                                                      | `getQuote` in `apps/web/src/lib/oneclick.ts` (checks 1Click's signature with the SDK's `verifyQuoteSignature`) and `checkQuote` in `packages/core/src/oneclick-response.ts`; `checkPayoutIntent` in `packages/core/src/hold.ts` | <!--n:claims.near_status_runs.value-->37<!--/n--> hourly runs kept, <!--n:claims.near_status_runs.unit#2-->4<!--/n--> with 1Click down; <!--n:claims.refusals.value-->37<!--/n--> of <!--n:claims.refusals.unit#1-->37<!--/n--> bad inputs refused |
| **Zcash × NoirWallet** · functionality (no weight published)                          | [NoirWallet payment, Dec 23](https://blockchair.com/zcash/transaction/143ef9444e042c359d12637469abd510e8adc07f95971c6255e255960713a8b0)                                                             | `startPocket` and `addPocketSpend` in `apps/web/src/lib/flows/group.ts`; `shieldedPayoutAddress` in `packages/core/src/zcash.ts` for the other direction                                                                        | <!--n:claims.browser_pocket_transparent_inputs.value-->0<!--/n--> transparent inputs; paid out as <!--n:claims.group_paid.value-->1.00, 2.00, 3.00<!--/n--> USDT                                                                                   |
| **Zcash × NoirWallet** · practical ZEC adoption (no weight published)                 | [Trace](https://underpass.linoxbt.tech/app/trace#transactions)                                                                                                                                      | `shieldedPayoutAddress` in `packages/core/src/zcash.ts`, which strips transparent receivers from unified addresses (ZIP 316)                                                                                                    | both NoirWallet payments on Dec 23 name no payer                                                                                                                                                                                                   |
| **Zcash × NoirWallet** · Value to the BNB Chain ecosystem (no weight published)       | [USDT landing on BNB Chain](https://bscscan.com/tx/0x146ca686bf20354217d6110d23d7286f109ee1d2f82dae5db0ebb0a757d383ae)                                                                              | `payGroup` in `apps/web/src/lib/flows/group.ts`; `createPayLink` in `apps/web/src/lib/flows/in.ts` for a pay link into the pool                                                                                                 | <!--n:claims.group_paid.value-->1.00, 2.00, 3.00<!--/n--> USDT to three BNB Chain addresses from one shielded payment                                                                                                                              |
| **Zcash × NoirWallet** · User experience and adoption potential (no weight published) | [Keep page](https://underpass.linoxbt.tech/app/keep)                                                                                                                                                | `useConnectZcash` in `apps/web/src/lib/zcash.tsx`, NoirWallet through the Zcash Wallet Adapter                                                                                                                                  | Bring back paid from NoirWallet on Dec 23, not finished yet (Limits)                                                                                                                                                                               |

### Every checked result

<!-- prettier-ignore-start -->
<!-- results:start (written by scripts/fill-readme.mjs from evidence/claims.json; do not edit by hand) -->

`pnpm verify` rechecks each row, with no wallet and no key, and exits 1 if any differs. 43 rows are read from public data (BNB Chain mainnet, the ASP's public snapshot, NearBlocks, Blockchair); the other 12 are read from records and frozen files in this repo. Rows marked "recorded from 1Click's status" are among those: 1Click now shows a confidential swap's status only to a caller with a partner key.

| Date | Result | Value | Proof |
| --- | --- | --- | --- |
| Dec 25 | A pay link for 0.02 BNB, paid in a browser on the live site with one NoirWallet approval: ZEC sent to 1Click | 0.01190392 ZEC | [Zcash transaction](https://blockchair.com/zcash/transaction/35ed367ae57cabc9917bf1b765b5f9e86d9bb04382e593fbbae570081b8bc635) · [record](evidence/chain/browser-2026-12-25/1-pay-link-zec.json) |
| Dec 25 | Transparent inputs of that payment | 0: paid from the shielded pool | [Zcash transaction](https://blockchair.com/zcash/transaction/35ed367ae57cabc9917bf1b765b5f9e86d9bb04382e593fbbae570081b8bc635) · [record](evidence/chain/browser-2026-12-25/1-pay-link-zec.json) |
| Dec 25 | That link's BNB, deposited into Privacy Pools v2 from its one-time address by the receiver's browser | 0.02 BNB | [BscScan](https://bscscan.com/tx/0xa3e10ba74b5870c5cbd3b1b10e7bf85077a873c0ddacd7a393370e38ea6f8d01) · [record](evidence/chain/browser-2026-12-25/3-pay-link-deposit.json) |
| Dec 25 | Two more pay links for 0.02 BNB each, from two browsers, paid together with one NoirWallet approval: ZEC sent to 1Click | 0.02499376 ZEC | [Zcash transaction](https://blockchair.com/zcash/transaction/5d8210c9ef76e59a36c2457fc7f5dce9ecbab519b6c6905d8e555e3d3893244f) · [record](evidence/chain/browser-2026-12-25/4-invoices-zec.json) |
| Dec 25 | Transparent inputs of that payment | 0: paid from the shielded pool | [Zcash transaction](https://blockchair.com/zcash/transaction/5d8210c9ef76e59a36c2457fc7f5dce9ecbab519b6c6905d8e555e3d3893244f) · [record](evidence/chain/browser-2026-12-25/4-invoices-zec.json) |
| Dec 25 | The first link's BNB, deposited into Privacy Pools v2 by its receiver's browser | 0.02 BNB | [BscScan](https://bscscan.com/tx/0xe635a88aa1f64897469d2dd7592a39f278c50b52bb6da6488cc99519808f9bdc) · [record](evidence/chain/browser-2026-12-25/6-invoice-first-deposit.json) |
| Dec 25 | The second link's BNB, deposited into Privacy Pools v2 by its receiver's browser | 0.02 BNB | [BscScan](https://bscscan.com/tx/0x53fcf783bf9c2cf59f3042c6939dfb4bc3278e26dc9a3ffcf5f5161c2089bdbb) · [record](evidence/chain/browser-2026-12-25/8-invoice-second-deposit.json) |
| Dec 25 | A Pocket on NEAR's private shard, filled with one NoirWallet approval: ZEC sent to 1Click | 0.01400000 ZEC | [Zcash transaction](https://blockchair.com/zcash/transaction/500f6da5bae329ff92816b9470f8e7ffa3b9950c41cd5468ae7fdec5ae3207fa) · [record](evidence/chain/browser-2026-12-25/9-pocket-fill.json) |
| Dec 25 | Transparent inputs of that payment | 0: paid from the shielded pool | [Zcash transaction](https://blockchair.com/zcash/transaction/500f6da5bae329ff92816b9470f8e7ffa3b9950c41cd5468ae7fdec5ae3207fa) · [record](evidence/chain/browser-2026-12-25/9-pocket-fill.json) |
| Dec 25 | That Pocket's BNB, deposited into Privacy Pools v2 from a one-time address | 0.02 BNB | [BscScan](https://bscscan.com/tx/0x88bc96f8cb23248fb3dfa0f7092e264a21fdbcacac738038209451158a924ddb) · [record](evidence/chain/browser-2026-12-25/11-pocket-pool-deposit.json) |
| Dec 25 | Time from that ZEC payment to the pool deposit | 2 h 7 min | [record](evidence/chain/browser-2026-12-25/11-pocket-pool-deposit.json) |
| Dec 23 | Paid from a Pocket in a browser on the live site: USDT three people on BNB Chain received, from one NoirWallet payment | 1.00, 2.00, 3.00 | [payout 1](https://bscscan.com/tx/0x146ca686bf20354217d6110d23d7286f109ee1d2f82dae5db0ebb0a757d383ae) · [payout 2](https://bscscan.com/tx/0xd38e34089c2bfbc4d122e3c4c3c316f40ed4b2c47c2f625de808d947f93d6f07) · [payout 3](https://bscscan.com/tx/0x6145b4ff12d89bf20b276838a894c364c1c3ce013226b8c66c3f293384fdd7b7) · [record](evidence/chain/pay-people/payouts.json) |
| Dec 23 | Minutes the ZEC sat on NEAR's private shard between the NoirWallet payment and the first payout | 62 | [record](evidence/chain/pay-people/payouts.json) |
| Dec 23 | After its hold on NEAR's private shard, ZEC the emptied Pocket sent back to shielded Zcash, recorded from 1Click's status | 0.00596277 ZEC | [Zcash transaction](https://blockchair.com/zcash/transaction/e82ebb5ae2d4e62e365e2322d285689e8430a6283fb8f404530e778d08867399) · [record](evidence/chain/browser-2026-12-23/5-pocket-empty.json) |
| Dec 23 | Paid in a browser on the live site with one NoirWallet approval: ZEC sent to 1Click for a Pocket on NEAR's private shard | 0.01500000 ZEC | [Zcash transaction](https://blockchair.com/zcash/transaction/143ef9444e042c359d12637469abd510e8adc07f95971c6255e255960713a8b0) · [record](evidence/chain/browser-2026-12-23/2-pocket.json) · [screens](evidence/chain/browser-2026-12-23/screens/) |
| Dec 23 | Transparent inputs of that payment, which an explorer would show as the payer | 0: paid from the shielded pool | [Zcash transaction](https://blockchair.com/zcash/transaction/143ef9444e042c359d12637469abd510e8adc07f95971c6255e255960713a8b0) · [record](evidence/chain/browser-2026-12-23/2-pocket.json) |
| Dec 23 | Paid the same way: ZEC sent to 1Click for a Bring back transfer (ZEC → BNB), held on NEAR's private shard for a random 2–12 h before it pays 0.02 BNB into the pool | 0.01329954 ZEC | [Zcash transaction](https://blockchair.com/zcash/transaction/fea6c23e5687e9f21de049cc750d5bbb5904ba5caadee1d22dcd26cac6cd7cce) · [record](evidence/chain/browser-2026-12-23/3-hold-in.json) |
| Dec 24 | That transfer released later, with the tab left open: BNB deposited into Privacy Pools v2 from a one-time address | 0.02 BNB | [BscScan](https://bscscan.com/tx/0x5c07fee0dedcbff2aead3b15a66450e25c8d574599660e9a3e092f0087a9a765) · [record](evidence/chain/browser-2026-12-23/6-hold-in-release.json) · [run](evidence/runs/2026-12-24T01-58Z-hold-in-release-PASS.json) |
| Dec 23 | Transparent inputs of that payment | 0: paid from the shielded pool | [Zcash transaction](https://blockchair.com/zcash/transaction/fea6c23e5687e9f21de049cc750d5bbb5904ba5caadee1d22dcd26cac6cd7cce) · [record](evidence/chain/browser-2026-12-23/3-hold-in.json) |
| Dec 23 | ZEC that NoirWallet's Shield moved into the shielded pool first, from the throwaway test wallet | 0.03546400 ZEC | [Zcash transaction](https://blockchair.com/zcash/transaction/83552a71cf7827821bee605420fd98addded532c700db65a2f4e0d76997e4782) · [record](evidence/chain/browser-2026-12-23/1-shield.json) |
| Dec 23 | A Keep in Zcash transfer pressed in the same browser: BNB deposited into Privacy Pools v2 from a throwaway test wallet, still waiting for the ASP | 0.02 BNB | [BscScan](https://bscscan.com/tx/0x90827af35662752b7cb4938aeac9a15b62322d5226dc0f00b44ccc6bb6f95a87) · [record](evidence/chain/browser-2026-12-23/4-bridge-out-deposit.json) · [run](evidence/runs/2026-12-23T19-08Z-browser-noirwallet-PASS.json) |
| Dec 18–22 | A Keep in Zcash transfer in the live app: BNB Chain wallet → Privacy Pools v2 → relayed withdrawal → confidential NEAR Intents swap → shielded ZEC. Addresses on its payout path that are the depositing wallet | 0 of 3 | [deposit](https://bscscan.com/tx/0x1ecccc99425616b85eb2e58d30971480466c515eb0c6eb7bd4938541943c4167) · [withdrawal](https://bscscan.com/tx/0x7d933903f458d7a06fa86aa49fec210bf98fa5b884f6b99eeeadf06ff24120f7) · [forward](https://bscscan.com/tx/0x4b03f18e1cdaec8bd43ad30aefdde7209f3dc8e9063c769cd2508efda0dfb29c) · [payout](https://blockchair.com/zcash/transaction/53ee577edf2fa915d4fbfb41775ada67549f0770a33c9f0792bf65638d8ac644) · [record](evidence/chain/bridge-out/2-withdrawal.json) |
| Dec 22 | ZEC delivered to the shielded address, recorded from 1Click's status (the Zcash transaction moved a little more into the shielded pool than that) | 0.01415297 ZEC | [Zcash transaction](https://blockchair.com/zcash/transaction/53ee577edf2fa915d4fbfb41775ada67549f0770a33c9f0792bf65638d8ac644) · [record](evidence/chain/bridge-out/3-forward.json) |
| Dec 22 | Confidentiality of its NEAR Intents swap, recorded from 1Click's status | `advanced` | [NEAR transaction](https://nearblocks.io/txns/4z4GYA4atQsViNv1EFwurmZcyWcNgHFSwQkMngGBY3eF) · [record](evidence/chain/bridge-out/3-forward.json) |
| Dec 22 | NEAR transactions of that swap, all succeeded | 4 | [record](evidence/chain/bridge-out/4-near.json) |
| Dec 18 | BNB deposits already in the pool when its 0.02 BNB went in | 111 | [record](evidence/chain/bridge-out/1-deposit.json) |
| Dec 18–22 | BNB deposits that came in between its deposit and its withdrawal | 7 | [record](evidence/chain/bridge-out/2-withdrawal.json) |
| Dec 22 | Deposits made before the withdrawal that could have funded it, leaving out those a ragequit has named | 72 | [record](evidence/chain/bridge-out/2-withdrawal.json) |
| Dec 22 | Of those, deposits of exactly 0.02 BNB, the same size | 29 | [record](evidence/chain/bridge-out/2-withdrawal.json) |
| Dec 22 | Earlier deposits left out because a ragequit named them: they left in public, so they can't have funded it | 47 | [record](evidence/chain/bridge-out/2-withdrawal.json) |
| Nov 23 – Dec 22 | BNB deposits into the pool in 30 days, which set how long the 5-deposit wait takes | 32, about 1 a day | [ASP snapshot](https://api-v2.0xbow.io/56/public/event-snapshot/payload?entrypoint=0xca1e072236D231130059eeA6Bfceb7F4e9a1F0C3) |
| Dec 23 | Bad inputs from a frozen set that the app's own checks refuse before paying, signing or sending (run offline, no network) | 37 of 37; 8 of 8 good inputs accepted | [run](evidence/runs/2026-12-23T09-20-14-449Z-refusals-PASS.json) · [set](evidence/frozen/refusals.json) |
| Dec 23 | Of those, tampered 1Click quotes that only the quote signature stops | 2 | [run](evidence/runs/2026-12-23T09-20-16-232Z-refusals-without-signature-FAIL.json) |
| Dec 21–23 | NEAR Intents status runs of the live site, hourly from Dec 21 (the last two are reruns 15 seconds apart), failures kept | 37 (33 all green; 4 with a failure, in 2 outages: Dec 22 10:23 and Dec 23 08:23 with its two reruns) | [status page](https://underpass.linoxbt.tech/app/trace#status) · [runs](evidence/runs/2026-12-23T09-20-32Z-near-health-PARTIAL.json) |
| Dec 21–23 | Of those, runs where a private account signed in and read its balance | 37 of 37 runs | [runs](evidence/runs/2026-12-23T09-20-32Z-near-health-PARTIAL.json) |
| Dec 22 | The NEAR and Zcash half alone, no pool and no wait: ZEC the payout moved into Zcash's shielded pool after a hold on NEAR's private shard | 0.01040171 ZEC | [BNB in](https://bscscan.com/tx/0x3722a919a79f72c2f4231e5ccd94dbdef07d366b53f3b7360fb41adfe553e276) · [Zcash out](https://blockchair.com/zcash/transaction/808acd4ee0998d45bc4f22b2ce281936e67c3cfae55c27e0a2056e0546e06d68) · [record](evidence/chain/zcash-shielded-payout.json) |
| Dec 22 | Baseline, the same swap without the pool: wallets it traces to | 1 | [BscScan](https://bscscan.com/tx/0x3722a919a79f72c2f4231e5ccd94dbdef07d366b53f3b7360fb41adfe553e276) · [record](evidence/chain/bsc-direct-swap.json) |
| Dec 22 | A second Keep in Zcash transfer through the live app, from a throwaway test wallet: BNB deposits already in the pool when its 0.02 BNB went in | 116 | [BscScan](https://bscscan.com/tx/0xbec85837c5ff06f4525b6e53ca98db7df14cc74a413b0ad6c0c7aaced43d4334) · [record](evidence/chain/bsc-pool-deposit.json) |
| Dec 22–23 | BNB deposits that came in between that deposit and its withdrawal | 7 | [record](evidence/chain/test-keep/1-withdrawal.json) |
| Dec 23 | Addresses on that transfer's BNB Chain path out that are the depositing wallet | 0 of 3 | [withdrawal](https://bscscan.com/tx/0x5dd814f66aefd6b6d4839c6b2a43efc09431107294032a1cd0544f904512ed28) · [forward](https://bscscan.com/tx/0xb19a6fc4c31e02b136cfc143aa7755290617443ade8b0f4e15b24f99e10238ce) · [record](evidence/chain/test-keep/1-withdrawal.json) |
| Dec 23 | Recipient of its swap, recorded from 1Click's status | a private account, not a Zcash address | [record](evidence/chain/test-keep/2-forward.json) |
| Dec 23–24 | Minutes from its BNB leaving for the swap to its ZEC payout, held on NEAR's private shard in between | 629 | [record](evidence/chain/test-keep/3-zcash.json) |
| Dec 24 | ZEC its payout moved into Zcash's shielded pool | 0.01200738 ZEC | [Zcash transaction](https://blockchair.com/zcash/transaction/85794a87002907fcaead96d076f57ccbac6dda3231ce551eab430796c9e54409) · [record](evidence/chain/test-keep/3-zcash.json) · [run](evidence/runs/2026-12-24T08-17Z-test-keep-delivered-PASS.json) |
| Dec 25 | Unit tests passing (simulated: fakes stand in for the chains and 1Click) | 1,813 in 73 files | [run](evidence/runs/2026-12-25T19-50-44-957Z-unit-PASS.json) |
| Dec 22 | Failed live runs on the first day (Dec 22), kept in the append-only runs folder | 3 | [runs](evidence/runs/) |

<!-- results:end -->
<!-- prettier-ignore-end -->

## How it works

**Keep in Zcash (BNB → shielded ZEC).** Your wallet deposits BNB into Privacy Pools v2. After the ASP approves it and the wait has passed (<!--n:code.standardDeposits-->1<!--/n--> later deposit and <!--n:code.standardHours-->6<!--/n--> hours on Standard, <!--n:code.laterDeposits-->5<!--/n--> and <!--n:code.waitHours-->24<!--/n--> on Full, then a random delay), the 0xbow relayer withdraws the note to a one-time address made in your browser. That address pays 1Click, and 1Click pays ZEC to your shielded address. With the hold on, the ZEC first waits a random <!--n:code.holdMinHours-->2<!--/n-->–<!--n:code.holdMaxHours-->12<!--/n--> h on NEAR's private shard.

**Bring back to BNB Chain (shielded ZEC → BNB).** NoirWallet pays a 1Click quote from its shielded balance. The BNB lands on a one-time address, which deposits it into the pool as a note no wallet of yours owns. **Withdraw** sends it later to any address you name.

**Pocket and Spend.** NoirWallet pays once into an account on NEAR's private shard owned by a one-time key. Each spend is one signed intent: exact BNB or USDT to a BNB Chain address, ZEC to a shielded address, or BNB into the pool. **Empty to Zcash** sends the rest back.

**Pay link.** The receiver's browser makes a one-time address and puts it after the `#` of a link, so it never reaches a server. The payer pays it from NoirWallet with one approval, and the receiver's device deposits the BNB into the pool.

Every transfer is a state machine (`packages/core/src/machine.ts`) saved in an encrypted vault in the browser, so a reload resumes where it stopped. Each step, refusal and recovery path is in [docs/technical.md](docs/technical.md).

## Threat model

| Hidden                                                 | Public                                                              |
| ------------------------------------------------------ | ------------------------------------------------------------------- |
| Which BSC wallet funds which Zcash wallet              | That your wallet deposited into Privacy Pools                       |
| Your Zcash balance and history                         | The relayer's withdrawal and the 1Click deposit and payout          |
| Balances held on NEAR's private shard                  | Amounts on BNB Chain, and each swap's Zcash recipient (NearBlocks)  |
| Which wallet owns a Bring back note (one-time account) | Your IP address, to the RPC, ASP, relayer, 1Click and the site host |

- **1Click** sees which one-time address paid which Zcash address, and NearBlocks shows the Zcash address inside the swap's intent. **0xbow** runs the ASP and the relayer, so your IP can tie your deposit to your withdrawal unless you withdraw from another network.
- **A quiet pool weakens timing.** With <!--n:claims.pool_deposits_30d.value-->32<!--/n--> deposits in 30 days, the Standard wait may put only <!--n:code.standardDeposits-->1<!--/n--> other deposit between yours and its withdrawal. Full asks for <!--n:code.laterDeposits-->5<!--/n--> and takes days.
- **Every 1Click quote is checked** against 1Click's signature and the exact request before funds move.
- **Keys live only in the browser.** Clearing site data without the encrypted backup in Settings loses them.

What each service sees, and every residual risk: [docs/technical.md](docs/technical.md#threat-model).

## Sponsor primitives

- **Privacy Pools v2 (0xbow) on BNB Chain** breaks the link: the withdrawal proves it spends one of the pool's deposits without saying which. Without it, a direct swap traces to 1 wallet.
- **NEAR Intents 1Click** carries the money across chains with `confidentiality: "advanced"`, and its private shard can hold the ZEC before payout.
- **Zcash's shielded pool** receives the payout, so the recipient never appears on chain. Transparent addresses are refused.

No Underpass server holds your keys or funds: the app is a static site and everything signs in the browser. Its Netlify functions forward 1Click calls (adding Underpass's partner key) and LI.FI quotes, serve the pool's stats and the hourly NEAR checks, and send the pool notifications you opt into. None of them can sign for you.

## Contracts and services

All on mainnet, from `packages/core/src/network.ts`, except the private shard's verifier, which is `CONFIDENTIAL_VERIFIER` in `packages/core/src/hold.ts`.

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

`pnpm verify` rechecks every VERIFIED claim, with no wallet and no key: <!--n:derived.public-->43<!--/n--> from public data (BNB Chain, Zcash, NEAR, 1Click's status, the ASP snapshot) and <!--n:derived.files-->12<!--/n--> from recorded runs and frozen sets in this repo, and it prints which for each. `pnpm check` runs everything CI runs. Settings, networks and each test are in [docs/technical.md](docs/technical.md#run-it-yourself).

## License

MIT. See [LICENSE](LICENSE).

Dependency notes: the 1Click SDK is MIT, but some of its runtime dependencies are GPL-3.0, which applies to a distributed bundle. The NoirWallet adapter (`@rhea-finance/zcash-wallet-adapter`) has no license yet; its maintainers list it as pending.
