# Judge walkthrough

A path through Underpass for a reviewer who has never seen it. Part 1 needs no funds and takes about five minutes. Part 2 follows a funded transfer. Part 3 maps each track's claims to the code.

Live app: https://underpass.linoxbt.tech · Docs: https://underpass.linoxbt.tech/docs/ · Repo: https://github.com/linoxbt/Underpass

## Part 1: no funds, five minutes

1. **Landing page.** The pool numbers under the hero are live. They come from `/api/pool/stats`, which reads the ASP's public snapshot and caches it for 15 minutes. Open that URL to see the raw answer, BNB and ppUSDT, each with a gate-wait estimate in seconds.
2. **Pool** (menu → Pool). Switch between BNB and ppUSDT. **New deposit waits** is the same estimate: 5 later deposits at the last 30 days' rate, or 24 hours, whichever is longer.
3. **Bridge.** Connect any BNB Chain wallet; you don't need to sign anything to look.
   - **From BNB Chain:** type an amount. The ZEC panel fills from a live 1Click quote with `confidentiality: "advanced"`. **Ready in** shows the expected wait for this asset. Switch **Pay with** to USDT and watch the fee line change to ppUSDT and the wait to the ppUSDT pool's.
   - Press **Fast**: **Ready in** becomes "after ASP review" and the release line warns of a smaller crowd.
   - Paste a transparent `t1…` Zcash address as the recipient. It is refused. A unified address keeps only its shielded receivers.
   - **Flip to From Zcash:** without NoirWallet, paste a shielded refund address; the card offers a ZIP-321 payment QR. **Deliver to** takes a BNB Chain address, with a BNB / USDT choice for what it receives.
4. **Privacy** (menu → Privacy). What each step leaves in public, and what an observer could pair it with.
5. **Docs → Reference → Security.** The threat model, what each outside party sees, and every check the browser makes before signing.

## Part 2: one funded transfer

A bridge out needs at least 0.02 BNB (or 11 USDT) plus about 0.0005 BNB for gas, and a shielded Zcash address.

1. **Unlock.** Two free signatures derive the vault key and the Privacy Pools account keys. Nothing leaves the browser.
2. **Bridge to Zcash.** The deposit proof is made in the browser, then your wallet sends it. Its hash appears on the transfer page with a BscScan link.
3. **Wait.** The transfer page shows the live gate: later deposits counted (your own excluded), hours left, and an estimate. Press **Notify me when it's ready** to get a push notification instead of keeping the tab open.
4. **Payout.** Back in the app, the relayer withdraws to a fresh one-time address (proof made in a Web Worker), that address pays 1Click, and ZEC arrives at the shielded address.
5. **Proof.** The transfer page lists every step with its explorer link: BscScan for the deposit, relayed withdrawal and forward; the NEAR Intents explorer for the swap; the Zcash explorer for the payout. **Copy as table** gives a markdown table of them.
6. **Receipt.** The privacy receipt lists the public events this transfer left and the crowd it hid in.

Changed your mind mid-way? **Don't want to bridge anymore?** returns the deposit to the wallet it came from (a public ragequit) or, once the ASP approves, withdraws it privately to an address you paste.

## Part 3: where each claim lives

| Claim                                                                                 | Code                                                                        | Tests                                                  |
| ------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- | ------------------------------------------------------ |
| Every 1Click quote is confidential and checked before funds move                      | `packages/core/src/oneclick.ts`, `oneclick-response.ts`                     | `oneclick.test.ts`, `oneclick-response.test.ts`        |
| The private-shard delay (Confidential Intents account, random 2–12 h, ERC-191 intent) | `packages/core/src/hold.ts`, `intents.ts`, `apps/web/src/lib/flows/hold.ts` | `hold.test.ts`, `flows/in.hold.test.ts`                |
| Payouts land shielded only (ZIP 316 decoding, transparent receivers dropped)          | `packages/core/src/zcash-ua.ts`, `zcash.ts`                                 | `zcash-ua.test.ts`, `zcash.test.ts`                    |
| Privacy Pools v2 SDK: keys, keystore, deposits, ASP, relayed withdrawals, ragequit    | `apps/web/src/lib/pools.ts`, `deposit.ts`, `withdraw.ts`                    | `pools.test.ts`, `deposit.test.ts`, `withdraw.test.ts` |
| USDT as ppUSDT through the router; unwrap on withdrawal with a gas top-up             | `apps/web/src/lib/yield.ts`                                                 | `yield.test.ts`, `flows/out.e2e.test.ts`               |
| Exit as USDT through withdraw-and-swap                                                | `apps/web/src/lib/withdraw.ts`, `flows/exit.ts`                             | `flows/exit.e2e.test.ts`                               |
| Anonymity gate (5 later deposits + 24 h, own deposits excluded)                       | `packages/core/src/gate.ts`                                                 | `gate.test.ts`                                         |
| Every transfer state and recovery path                                                | `packages/core/src/machine.ts`                                              | `machine.test.ts`, `machine.spec.test.ts`              |
| Relayer fee quotes checked before relaying                                            | `packages/core/src/relayer-quote.ts`                                        | `relayer-quote.test.ts`                                |
| Ready notifications without sending keys or addresses to a server                     | `apps/push/`, `packages/core/src/notify.ts`                                 | `apps/push/src/*.test.ts`, `notify.test.ts`            |

Run everything with `pnpm install && pnpm check`: formatting, types, lint, about 1,100 tests and the builds.

## What is not hidden

Deposits and their amounts on BNB Chain, the ZEC payment into a bridge in, the user's IP to the RPCs and the relayer, and the fact that someone used Underpass. The privacy page and the security reference say so, and each receipt lists them.
