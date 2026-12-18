# Submission checklist

## Required links

- [ ] GitHub repository (public, MIT license, README with setup and threat model)
- [ ] Live demo URL (static export of `apps/web`, built with `NEXT_PUBLIC_NETWORK=mainnet`)
- [ ] Demo video, 3 minutes or less (see `demo-script.md`)
- [ ] X post (draft below)

## Before recording

- [ ] Deposit at least 0.02 BNB by Dec 26 so the note clears the ASP and the anonymity gate before recording
- [ ] Set `NEXT_PUBLIC_ONE_CLICK_API_KEY` (Distribution Channel key) in the deploy environment
- [ ] Set `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` so mobile wallets can connect
- [ ] Run one small bridge in from NoirWallet and one private exit
- [ ] Ask in the builder Telegram whether one project may enter more than one track

## Track write-ups

**Zcash track (primary).** Underpass brings BNB Chain users into Zcash's shielded pool and back. Bridge-out payouts land directly in a shielded unified address (Underpass strips any transparent receiver from it first, so the payout can't be public), and bridge-in payments leave from NoirWallet's shielded balance through the NoirWallet adapter, so the user's Zcash activity is never transparent.

**Privacy Pools track.** Underpass uses Privacy Pools v2 on BNB Chain (deposit, ASP review, relayed withdrawal, ragequit) as the unlinking step of a cross-chain bridge, and adds an anonymity-set gate (5 later deposits and 24 hours) so withdrawals aren't matched by timing. Contracts used: Entrypoint `0xca1e072236D231130059eeA6Bfceb7F4e9a1F0C3`, PoolVault `0x0Eb42804BF897662aF851370eaeAdcDBEC1b97ed`, Keystore `0x6E463391c79b7e1A88eF26E0B023f9A6C9938a71`, PrivacyPoolRelay `0x01a8Fa4dbb60187aD8d3c3d08E7Fb8C14198A461`, ASP registry `0x259C0BEa1d783c202509BD3b2688d23b8AEf58B0`.

**NEAR Intents track.** Every swap goes through 1Click with `confidentiality: "advanced"`, so swap details stay off public NEAR. Bridge out uses `EXACT_INPUT` from a one-time address; bridge in uses `EXACT_OUTPUT` so the one-time address receives exactly what it deposits.

## X post draft

> Built Underpass for the BNB Chain privacy hackathon: a privacy bridge between BNB Chain and shielded Zcash.
>
> Privacy Pools breaks the link on BSC, NEAR Intents swaps with confidentiality on, ZEC lands shielded.
>
> Nobody can tell which BSC wallet funds which Zcash wallet. Everything else is disclosed in a per-transfer privacy receipt.
>
> [demo link] [repo link]
