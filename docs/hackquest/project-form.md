# HackQuest project form: Underpass

Copy each block into the matching field. The images in this folder are 1280×720, the size HackQuest asks for.

---

## Logo

`logo.png` (512×512)

## Name

```
Underpass
```

## Intro (159 / 200)

```
Privacy bridge between BNB Chain and shielded Zcash. Privacy Pools breaks the deposit link, NEAR Intents swaps with confidentiality on, and ZEC lands shielded.
```

## Sector (pick 2)

- **DeFi**
- **Infra**

## Tech Tag (8 / 8)

Pick from the list: **React**, **Next**, **Web3**, **Node**

Then use **Add New** for: **Privacy Pools**, **NEAR Intents**, **Zcash**, **BNB Chain**

## MVP Link

```
https://underpass.linoxbt.tech
```

## Project Link

```
https://github.com/linoxbt/Underpass
```

The repo is public.

## X (Twitter) Link

Your own handle. The post is in `docs/submission/x-post.md`.

## Wallet

Connect the BNB Chain wallet that should receive the prize.

## Images (4 / 4), in this order

1. `1-landing.png`: landing page
2. `2-bridge.png`: the bridge, BNB Chain to shielded Zcash, with a live rate
3. `5-trace.png`: the trace page, finding no public link from the wallet to the payout
4. `4-pool.png`: live BNB pool stats from the ASP

`3-privacy.png` (what Underpass hides and what stays public) is a spare. All five were retaken from the live site on Dec 23, 2026.

## Videos

- **Demo Video**: still to record. The shot list is in `docs/submission/video.md` (under 3 minutes).
- **Pitch Video**: optional. A 1-minute version of the problem and the solution is enough.

---

## Description

Paste as is. The headings and lists keep their layout in the editor.

```
Underpass is a privacy bridge between BNB Chain and shielded Zcash. You send BNB or USDT on BNB Chain and receive ZEC in a shielded address, or the other way round, and nobody can tell which BNB Chain wallet funded which Zcash wallet.

THE PROBLEM
Today, getting from BNB Chain into Zcash's shielded pool means going through an exchange or a public bridge. Both record the link: this BNB Chain wallet paid, that Zcash address received. The Zcash side can be fully shielded and still be tied to you by the hop that got you there.

HOW UNDERPASS BREAKS THE LINK
1. Privacy Pools v2 (BNB Chain). Your BNB or USDT goes into the Privacy Pool. Later a relayer withdraws it with a zero-knowledge proof to a fresh one-time address, so on-chain nothing ties the withdrawal to your deposit. The ASP keeps illicit funds out, and a declined deposit can always be taken back (ragequit).
2. An anonymity wait. A note is spent only after 5 later deposits and 24 hours, plus a random 1–12 h delay, so the withdrawal can't be matched to the deposit by timing. Fast mode skips it, with a warning, and the receipt marks the smaller crowd.
3. NEAR Intents 1Click, confidential. Every swap is quoted with confidentiality "advanced", and the browser checks 1Click's ed25519 signature and that the request was echoed back before any funds move. An optional hold parks the ZEC on NEAR's private shard for a random 2–12 h, then pays it out in parts of random size through intents only the one-time key signs.
4. Shielded Zcash only. Underpass decodes the unified address (ZIP 316, all 60 test vectors pass), drops any transparent receiver and refuses transparent addresses, so a payout can never land in public. Bridge in pays from NoirWallet's shielded balance, or from any Zcash wallet through a ZIP-321 QR.

WHAT YOU GET
- One bridge page for both directions, BNB and USDT, mainnet and testnet
- A step-by-step tracker for every transfer, with on-chain proof links on BscScan, NEAR and Zcash
- A per-transfer privacy receipt: what stayed private, what was public, and what each public event can be paired with
- Recovery at every step: ragequit, withdraw to another wallet, refunds, resume after a reload or crash
- An encrypted vault backup, and optional notifications when a waiting bridge can finish
- A live Status page that checks the confidential 1Click path every hour

NO NEW TRUST
Underpass deploys no contracts and runs no custody. Everything runs in your browser on existing mainnet infrastructure: Privacy Pools v2 on BNB Chain, NEAR Intents 1Click and Zcash. Keys are derived from your wallet signature and kept in an encrypted local vault. The only server pieces are a quote relay that adds the 1Click partner key, a pool-stats cache and an opt-in notification service, and none of them sees a key or touches funds.

HONEST ABOUT LIMITS
Deposits, BNB Chain amounts and your IP address (to the services you call) stay visible, and the app and docs say so. The BNB pool is quiet, about one deposit a day, so Full privacy can take several days. The app shows the live estimate before you start.

LINKS
- App: https://underpass.linoxbt.tech
- Docs: https://underpass.linoxbt.tech/docs/
- How it works: https://underpass.linoxbt.tech/docs/how-it-works
- NEAR Intents, with the recorded mainnet run: https://underpass.linoxbt.tech/docs/reference/near-intents
- Contracts: https://underpass.linoxbt.tech/docs/reference/contracts
- Live checks: https://underpass.linoxbt.tech/app/status

TRACKS
- Zcash × NoirWallet: shielded-only payouts, a NoirWallet adapter for bridge in, ZIP 316 and ZIP 321
- NEAR Intents (Confidential payments): confidentiality "advanced" on every quote, signed-quote checks, a private-shard hold with split release
- Privacy Pools v2: native BNB and yield-bearing ppUSDT, relayed withdrawals, withdraw-and-swap, ragequit, an anonymity wait
```

## Progress During Hackathon

```
Built from scratch during the hackathon, Dec 17–22, 2026 (72 commits).

- Dec 17: monorepo (Next.js, TypeScript, viem, wagmi), and live checks of every open question against the real endpoints: 1Click confidential quotes, shielded Zcash payouts, the Privacy Pools ASP and relayer.
- Dec 18: the core state machine, tested on every transition (1,000+ unit tests); the Privacy Pools v2 SDK (keystore, deposits, relayed Groth16 withdrawals in a Web Worker, ragequit); 1Click quotes with signature and echo checks; ZIP 316 address handling; the NoirWallet adapter; the anonymity wait; the landing page, app and logo.
- Dec 19: three audit-and-fix rounds covering stuck funds, crash recovery, CSP, an RPC split and privacy accounting. Added USDT through ppUSDT, withdraw-and-swap, fast mode, the private-shard hold, ZIP-321 QR pay-in, one-step delivery, push notifications, the docs site and the on-chain proof page.
- Dec 21–22: split release from the private shard; hourly live checks of the confidential path with a Status page; a recorded mainnet confidential-intents run (BNB to the private shard to shielded ZEC); live browser runs on mainnet; a fix for a note-status bug found in a live run.

Mainnet evidence:
- Confidential-intents run, Dec 22: BSC deposit 0x3722a919a79f72c2f4231e5ccd94dbdef07d366b53f3b7360fb41adfe553e276, shielded Zcash payout 808acd4ee0998d45bc4f22b2ce281936e67c3cfae55c27e0a2056e0546e06d68 (block 3,703,049)
- Live app bridge, Privacy Pools deposit, Dec 22: 0xbec85837c5ff06f4525b6e53ca98db7df14cc74a413b0ad6c0c7aaced43d4334
```

## Fundraising Status

Check this is true for you before pasting.

```
Not raised. Self-funded and open to grants and ecosystem support from BNB Chain, Zcash, NEAR and Privacy Pools.
```

## Deployment Details

- **Ecosystem Deployed:** BNB Chain
- **Testnet/Mainnet:** Mainnet

**Contract address & deployed link:**

```
Live app (BNB Chain mainnet): https://underpass.linoxbt.tech
Contracts page in the docs: https://underpass.linoxbt.tech/docs/reference/contracts

Underpass deploys no contracts of its own. It runs in the browser against the official Privacy Pools v2 contracts on BNB Chain mainnet:
- Entrypoint: https://bscscan.com/address/0xca1e072236D231130059eeA6Bfceb7F4e9a1F0C3
- PoolVault: https://bscscan.com/address/0x0Eb42804BF897662aF851370eaeAdcDBEC1b97ed
- Keystore: https://bscscan.com/address/0x6E463391c79b7e1A88eF26E0B023f9A6C9938a71
- PrivacyPoolRelay: https://bscscan.com/address/0x01a8Fa4dbb60187aD8d3c3d08E7Fb8C14198A461
- ppUSDT: https://bscscan.com/address/0x6C17bE9c864254CA4b2d36223f31AdE94B4d64c2
- ppUSDT router: https://bscscan.com/address/0x9929Ad2Edc2E0B5D59C3f5b2910812D0c8b84E16
- ASP registry: https://bscscan.com/address/0x259C0BEa1d783c202509BD3b2688d23b8AEf58B0

Swaps: NEAR Intents 1Click (confidentiality "advanced"). Payouts: Zcash mainnet, shielded only.

Mainnet transactions made by Underpass:
- Pool deposit from the app: https://bscscan.com/tx/0xbec85837c5ff06f4525b6e53ca98db7df14cc74a413b0ad6c0c7aaced43d4334
- Confidential run, BSC leg: https://bscscan.com/tx/0x3722a919a79f72c2f4231e5ccd94dbdef07d366b53f3b7360fb41adfe553e276
- Confidential run, NEAR hold: https://nearblocks.io/txns/8g3VXeGp3RR3nVF2QzQ5RvvxTkATivdNrhrvX7zePqQK and https://nearblocks.io/txns/FXsJw1bjSmwYs8YLNAqgQthakesbCQfzPvdpyugAxpiw
- Confidential run, NEAR release: https://nearblocks.io/txns/7okiX5yPTRH2ck5Rec5HaFW6mt6vBn517MV3d59Y6iFz and https://nearblocks.io/txns/HGu9oYqzxu8UiYTTwoLzt3LzgjuAk1t4FJdg2oMWEN7a
- Confidential run, 1Click status: https://1click.chaindefuser.com/v0/status?depositAddress=0x71C4053Ad45b95CBfC624444896c4873A3a00874
- Confidential run, shielded ZEC payout: https://mainnet.zcashexplorer.app/transactions/808acd4ee0998d45bc4f22b2ce281936e67c3cfae55c27e0a2056e0546e06d68
```

## Deployment Details: second entry (Zcash)

Add this as its own entry if the form allows more than one. If it allows only one, keep BNB Chain.

- **Ecosystem Deployed:** Zcash
- **Testnet/Mainnet:** Mainnet

```
Zcash mainnet integration (no contracts: Zcash has no smart contracts; Underpass pays into and out of the shielded pool directly).

Live app: https://underpass.linoxbt.tech
Zcash docs: https://underpass.linoxbt.tech/docs/guides/bridge-in and https://underpass.linoxbt.tech/docs/guides/bridge-out

What runs on Zcash mainnet:
- Bridge out (BNB Chain → Zcash): ZEC is paid straight into a shielded unified address. Underpass decodes the address (ZIP 316, all 60 test vectors pass), drops any transparent receiver and refuses transparent addresses, so a payout can never land in public.
- Bridge in (Zcash → BNB Chain): ZEC is paid from NoirWallet's shielded balance through the NoirWallet adapter (@rhea-finance/zcash-wallet-adapter), or from any Zcash wallet through a ZIP-321 payment QR, with a shielded refund address.

Mainnet proof:
- Shielded ZEC payout from a BNB Chain deposit, Dec 22, 2026, block 3,703,049: https://mainnet.zcashexplorer.app/transactions/808acd4ee0998d45bc4f22b2ce281936e67c3cfae55c27e0a2056e0546e06d68
```
