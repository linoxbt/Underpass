# NEAR Intents and confidentiality

Underpass uses [NEAR Intents](https://docs.near-intents.org) 1Click for both swaps between BNB Chain and Zcash. Every quote asks for confidentiality level `advanced`, and the optional delay keeps the ZEC in a Confidential Intents account on NEAR's private shard. This page lists exactly what Underpass asks 1Click for, what it checks before it trusts an answer, and how you can check it yourself.

## Why confidentiality matters here

Privacy Pools breaks the link between your BNB wallet and the withdrawal. The swap to Zcash can put it back: a public swap shows the amount and the moment the BNB arrives, and the moment and amount of the ZEC payout. A watcher can pair the two by amount and time.

Confidential intents remove what the watcher pairs on:

| Without confidential intents                               | With Underpass's hold                                         |
| ---------------------------------------------------------- | ------------------------------------------------------------- |
| The swap's input and output appear on NEAR's public ledger | The swap settles in a private account on NEAR's private shard |
| ZEC leaves within minutes of the BNB arriving              | ZEC leaves 2–12 hours later, at a random time                 |
| One payout of the swapped amount                           | A large hold leaves in 2 or 3 parts of random size            |
| The payout pairs with one swap                             | The payout pairs with any swap in the window                  |

## What Underpass asks 1Click for

| Call                                                        | When                                                               | Confidential part                                                       |
| ----------------------------------------------------------- | ------------------------------------------------------------------ | ----------------------------------------------------------------------- |
| `POST /v0/quote` with `recipientType: CONFIDENTIAL_INTENTS` | Keep in Zcash with the delay: BNB into the private account         | The account is the one-time key's address on NEAR's private shard       |
| `POST /v0/quote` with `depositType: CONFIDENTIAL_INTENTS`   | The release: ZEC from the private account to your shielded address | Paid from the private balance, not a public deposit                     |
| `POST /v0/generate-intent`, `POST /v0/submit-intent`        | The release                                                        | An ERC-191 intent signed by the one-time key, after Underpass checks it |
| `POST /v0/auth/authenticate`, `GET /v0/account/balances`    | Before the release                                                 | The one-time key signs in to read its own private balance               |
| `GET /v0/status`                                            | Every step                                                         | Tracks each swap to `SUCCESS`, refund or failure                        |

Every quote carries `confidentiality: "advanced"`, also on swaps without the delay.

## What Underpass checks

- **The quote is from 1Click.** Each quote's ed25519 signature is checked against 1Click's pinned key with the SDK's `verifyQuoteSignature` before anything is sent.
- **The quote is for this request.** The quote must echo the request exactly: assets, amount, deposit and recipient types, recipient, refund address and confidentiality level. The signature doesn't cover the confidentiality level, so that echo is checked on its own.
- **The release intent can only pay this release.** Before the one-time key signs, `checkPayoutIntent` confirms the intent is signed by this transfer's account, sends to the release quote's deposit address only, moves ZEC only, moves no more than is held, and expires soon.
- **The sign-in authorizes nothing.** The sign-in message carries no intents and a nonce built from the verifier's current salt, so it can't be replayed as a transfer.

## Live checks

Every hour a scheduled function runs the confidential path up to the point where money would move:

1. 1Click lists BNB and ZEC.
2. A signed `advanced` quote from BNB into a brand-new private account.
3. A signed `advanced` quote from that private account to a shielded Zcash address.
4. The private shard's current nonce salt, read from `intents.near` on NEAR mainnet.
5. A sign-in to the new private account with an ERC-191 message, and a read of its (empty) balance.

Every quote is dry and every account is new, so a run moves nothing and carries nothing about any user. The latest results, the pass rate of each check over two weeks and the last 48 runs are on the [status section](https://underpass.linoxbt.tech/app/trace#status) of the Trace page. The raw results are at [`/api/near/health`](https://underpass.linoxbt.tech/api/near/health).

## A recorded mainnet run

`pnpm evidence:near` in `packages/live` runs the Keep in Zcash path with real funds, using Underpass's own quote builders and checks:

1. `init` makes a one-time key. You fund its address with a little BNB.
2. `run` gets a signed confidential quote into the key's private account, sends the BNB, waits for the swap, signs in and reads the private balance, gets a signed release quote, checks and signs the release intent, and waits for the shielded ZEC.
3. Every step's BscScan transaction, NEAR transaction hashes, intent hashes and Zcash transaction are written to `evidence/runs/2026-12-22-near-confidential-run.json`. The Zcash recipient is not written down.

`run` can be stopped and started again; it picks up where it left off. `sweep` sends the leftover gas back.

### The run of December 22, 2026

| Step                                             | Result                                                                                                                                                                                                                     |
| ------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Signed `advanced` quote into the private account | 0.01497665 BNB quoted to 0.01092847 ZEC                                                                                                                                                                                    |
| BNB deposit on BNB Chain                         | [0x3722a919…e276](https://bscscan.com/tx/0x3722a919a79f72c2f4231e5ccd94dbdef07d366b53f3b7360fb41adfe553e276)                                                                                                               |
| Swap into the private account                    | NEAR [8g3VXeGp…PqQK](https://nearblocks.io/txns/8g3VXeGp3RR3nVF2QzQ5RvvxTkATivdNrhrvX7zePqQK), [FXsJw1bj…xpiw](https://nearblocks.io/txns/FXsJw1bjSmwYs8YLNAqgQthakesbCQfzPvdpyugAxpiw); no public destination transaction |
| Private balance, read by the one-time key        | 0.01092171 ZEC                                                                                                                                                                                                             |
| Release intent, checked and signed               | intent `FQc4mWxZzcQCsVJ2x6jE1jYAfBSxgj9LB2wx4cQmTkhv`                                                                                                                                                                      |
| Release settled on NEAR                          | [7okiX5yP…6iFz](https://nearblocks.io/txns/7okiX5yPTRH2ck5Rec5HaFW6mt6vBn517MV3d59Y6iFz), [HGu9oYqz…EN7a](https://nearblocks.io/txns/HGu9oYqzxu8UiYTTwoLzt3LzgjuAk1t4FJdg2oMWEN7a)                                         |
| Shielded ZEC delivered                           | 0.01028171 ZEC, [808acd4e…6d68](https://mainnet.zcashexplorer.app/transactions/808acd4ee0998d45bc4f22b2ce281936e67c3cfae55c27e0a2056e0546e06d68)                                                                           |

The deposit to the shielded payout took about two minutes, because this run releases as soon as the swap lands. The app waits a random 2–12 hours first.

## Verify in 3 minutes

1. Open the [status section](https://underpass.linoxbt.tech/app/trace#status) of Trace: five checks, run hourly against mainnet.
2. Open [`/api/near/health`](https://underpass.linoxbt.tech/api/near/health) and look at `detail` for the two quote checks: `signed, advanced`.
3. Open `evidence/runs/2026-12-22-near-confidential-run.json` in the repository and follow the BscScan link. The hold's recorded status shows the swap into the private account with no public destination transaction; the release's shows the Zcash payout. 1Click now answers its status links only to a caller with a partner key.
4. Read the checks in the code: `packages/core/src/oneclick.ts` (quote bodies), `packages/core/src/oneclick-response.ts` (echo check), `packages/core/src/hold.ts` (`checkPayoutIntent`, sign-in, split release), `apps/push/src/near-health.ts` (the live checks).
