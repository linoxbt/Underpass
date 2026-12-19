# Submission

Due on HackQuest by **Jan 15, 2027, 23:59**. Live app: https://underpass.linoxbt.tech (mainnet build). Docs: https://underpass.linoxbt.tech/docs/

## Checklist

**Every submission**

- [ ] Public GitHub repository. The work is on `main`; the repo is still private. Make it public before submitting.
- [x] MIT license, README with setup, threat model, contract addresses and NoirWallet integration steps
- [x] Live app website
- [ ] Demo video, 3 minutes or less (`docs/demo-script.md`)
- [ ] X post or thread (`docs/x-thread.md`)
- [x] Judge walkthrough (`docs/judge-walkthrough.md`), linked from the HackQuest description

**Before recording**

- [ ] Demo deposit of at least 0.02 BNB by Dec 26, so the ASP review (up to 7 days) and the anonymity gate (5 later deposits and 24 h) finish before the video. One went in on Dec 18 and is in ASP review; **Fast** can pay it out as soon as the ASP approves.
- [ ] Optional: one 11+ USDT bridge out, to show the ppUSDT path end to end
- [ ] Turn on `NEXT_PUBLIC_ENABLE_HOLD` after one funded hold test, so the private-shard delay is live
- [ ] One small bridge in from NoirWallet (about 0.014 ZEC plus fees for a 0.02 BNB note), then one private exit to a fresh address
- [ ] Fill in the transaction table below from those runs
- [ ] Ask in the builder Telegram whether one project may enter all three tracks
- [ ] Re-read fees, the pool minimum and relayer details from live endpoints: `pnpm --filter @underpass/probes probe infra.entrypoint infra.relayer q1`, with `ONE_CLICK_API_KEY` set for `q1`

## Transactions from one full flow

Required by the Zcash track. Fill in after the funded runs: **Copy as table** on the transfer page gives this table with explorer links.

| Step                                | Chain     | Hash or status |
| ----------------------------------- | --------- | -------------- |
| Pool deposit                        | BNB Chain |                |
| Relayed withdrawal                  | BNB Chain |                |
| Forward to 1Click                   | BNB Chain |                |
| 1Click swap (NEAR Intents explorer) | NEAR      |                |
| Shielded ZEC payout                 | Zcash     |                |

## Zcash track

**The problem.** BNB Chain users who want Zcash's privacy have to pass through an exchange or a public bridge, and both tie their BNB Chain wallet to the ZEC they receive. The Zcash side can be fully shielded and still be linked by the hop that got there.

**The ZEC use case.** Underpass moves value between BNB Chain and Zcash's shielded pool without that link. Bridge-out payouts land directly in a shielded unified address: Underpass decodes the address (ZIP 316), drops any transparent receiver and refuses transparent addresses, so the payout can't land in public. Bridge-in payments leave NoirWallet's shielded balance through the NoirWallet adapter, or come from any Zcash wallet through a ZIP-321 payment QR with a shielded refund address. The user's Zcash activity is never transparent.

**Value to BNB Chain.** It gives BNB Chain users a private route into and out of the largest shielded pool, paid in BNB or USDT, and brings Zcash holders onto BNB Chain as private pool notes they can exit to any fresh address. Every step runs in the browser on existing mainnet infrastructure: no new contracts, and no Underpass server holds keys or funds. An optional notification service tells users when a waiting bridge can finish.

## NEAR Intents track

**Nomination: Confidential payments.**

`confidentiality: "advanced"` is set on every quote Underpass makes (`DEFAULT_CONFIDENTIALITY` in `packages/core/src/oneclick.ts`, used by `bridgeOutQuote`, `bridgeInQuote` and `holdPayoutQuote`). Before any funds move, the browser checks each quote carries 1Click's signature and echoes the request, confidentiality included. Bridge out uses `EXACT_INPUT` from a one-time address; bridge in uses `EXACT_OUTPUT` so the one-time address receives exactly what it deposits. An optional hold pays the swap into the one-time key's Confidential Intents account, waits a random 2 to 12 hours, then pays out through an ERC-191 intent the browser checks and the one-time key signs.

**Value and users.** A public intent on NEAR would print the swap's two sides next to each other, which is exactly the link the rest of the bridge works to break. Confidential swaps keep that pairing off public NEAR. The target user is someone moving between BNB Chain and Zcash who doesn't want their BNB Chain wallet tied to their Zcash wallet: a saver moving into shielded ZEC, or a Zcash holder entering BNB Chain without exposing their Zcash history.

## Privacy Pools v2 track

**User problem.** Any bridge pays out to an address that can be traced back to the deposit. Privacy Pools breaks that link on BNB Chain while letting the ASP keep illicit funds out.

**SDK features used:** account keys derived from a wallet signature, keystore registration, native BNB deposits with the deposit secret kept in an encrypted local vault (so a rejected deposit can always be ragequit, even after a crash), ASP status and note discovery, relayer fee quotes checked before relaying, relayed withdrawals with Groth16 proofs in a Web Worker, ragequit, **yield-bearing ppUSDT deposits through the router** (USDT lent on Aave while it waits), **ppUSDT withdrawals that unwrap to USDT with the relayer's gas top-up**, and **withdraw-and-swap** through the v2 swap contract so a BNB note can exit as USDT. On top, Underpass adds an anonymity-set gate: a note is spent only after 5 later deposits and 24 hours, so a withdrawal can't be matched to its deposit by timing. **Fast** mode lets a user skip the gate after ASP approval, and the receipt then marks the smaller crowd. A one-step **Deliver to** exits a bridge-in note to any address on its own once the gate opens.

**Contracts used** (BNB Chain): Entrypoint `0xca1e072236D231130059eeA6Bfceb7F4e9a1F0C3`, PoolVault `0x0Eb42804BF897662aF851370eaeAdcDBEC1b97ed`, Keystore `0x6E463391c79b7e1A88eF26E0B023f9A6C9938a71`, PrivacyPoolRelay `0x01a8Fa4dbb60187aD8d3c3d08E7Fb8C14198A461`, ppUSDT `0x6C17bE9c864254CA4b2d36223f31AdE94B4d64c2` and its router `0x9929Ad2Edc2E0B5D59C3f5b2910812D0c8b84E16`, ASP registry `0x259C0BEa1d783c202509BD3b2688d23b8AEf58B0`. The full list is in the README.

**What stays private:** which deposit a withdrawal spends, so which BNB Chain wallet funded which Zcash wallet. Deposits, amounts on BNB Chain and the user's IP address stay visible, and the README says so. Each transfer has a privacy receipt listing its public events and what each can be paired with.

## X post draft

The full thread is in `docs/x-thread.md`. The single post:

> Underpass: a privacy bridge between BNB Chain and shielded Zcash.
>
> Privacy Pools breaks the link on BNB Chain, NEAR Intents swaps with confidentiality on, and the ZEC lands shielded.
>
> Nobody can tell which BNB Chain wallet funds which Zcash wallet. Everything else is disclosed in a per-transfer privacy receipt.
>
> https://underpass.linoxbt.tech
> [repo link] [video link]
