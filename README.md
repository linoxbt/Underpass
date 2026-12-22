# Underpass

A privacy bridge between BNB Chain and shielded Zcash. **Nobody can tell which BSC wallet funds which Zcash wallet.**

That a bridge happened is still public. Underpass hides who is on each side by joining three systems:

1. **Privacy Pools v2** (0xbow) on BNB Chain breaks the link between your BSC wallet and the funds that leave it. Its ASP admits only approved deposits; anything declined can always leave by ragequit.
2. **NEAR Intents 1Click** swaps BNB or USDT and ZEC with `confidentiality: "advanced"`, so the swap is not public on NEAR.
3. **Zcash's shielded pool** receives bridge-out payouts directly (a dry 1Click quote to a shielded unified address passes) and funds bridge-in payments from NoirWallet's shielded balance.

No Underpass server holds keys or funds. The app is a static site; everything signs in your browser. A few small Netlify functions sit beside it: **ready notifications** (optional, so a user can close the tab while a bridge waits), a **1Click proxy** that adds the partner key server-side, and a **LI.FI proxy** for USDT exit quotes, and a cached **pool-stats** endpoint for pool numbers and wait estimates.

**Live:** [underpass.linoxbt.tech](https://underpass.linoxbt.tech) (mainnet build) · **Docs:** [underpass.linoxbt.tech/docs](https://underpass.linoxbt.tech/docs/) · **Judges:** start with the [walkthrough](docs/judge-walkthrough.md).

> Status: phases 0 to 13 are built. The full flows are code-complete but have not yet run end to end with real funds; see [What still needs funds](#what-still-needs-funds).

## For NEAR Intents judges: verify in 3 minutes

Underpass uses 1Click confidential intents in its main flow. Every quote asks for `advanced` confidentiality. With the delay on, a bridge out swaps BNB into a Confidential Intents account on NEAR's private shard. The ZEC leaves 2–12 hours later, in 2 or 3 parts of random size when the hold is large. Each part is paid by an ERC-191 intent that the transfer's one-time key signs after Underpass checks it.

1. **Live:** [Status](https://underpass.linoxbt.tech/app/status) runs the confidential path against mainnet every hour: signed `advanced` quotes into and out of a private account, the private shard's salt from `intents.near`, and a private-account sign-in. The raw results are at [`/api/near/health`](https://underpass.linoxbt.tech/api/near/health).
2. **On chain:** `docs/evidence/near-confidential-run.json` records a real BNB → private shard → shielded ZEC run from December 22, 2026. It has the BscScan, NEAR, intent and Zcash hashes, made by `pnpm -C packages/probes evidence:near`.
3. **In code:**
   - `packages/core/src/oneclick.ts`: the quote bodies.
   - `apps/web/src/lib/oneclick.ts` and `packages/core/src/oneclick-response.ts`: the ed25519 signature and echo checks.
   - `packages/core/src/hold.ts`: `checkPayoutIntent`, the sign-in and the split release.
   - `apps/web/src/lib/flows/out.ts`: the flow.
4. **Why it matters:** [NEAR Intents and confidentiality](https://underpass.linoxbt.tech/docs/reference/near-intents).

## How it works

**Bridge out (BNB → shielded ZEC)**

1. Your wallet deposits BNB into the pool (public).
2. The ASP reviews the deposit.
3. The anonymity gate holds the note until **5 later deposits and 24 hours** have passed, counted from the ASP's public event snapshot.
4. A fresh one-time BSC key is made in the browser. The 0xbow relayer withdraws the note to it; your wallet signs nothing on-chain.
5. 1Click quotes BNB → ZEC for what arrived (refunds go back to the one-time address) and the one-time key forwards the BNB to the quote's deposit address.
6. 1Click pays ZEC straight to your shielded address.

**Optional: hold on NEAR's private shard** (`NEXT_PUBLIC_ENABLE_HOLD=true`, off by default)

- Instead of paying Zcash at once, the swap pays ZEC into a Confidential Intents account owned by the one-time key's EVM address.
- After a random 2–12 h wait, 1Click quotes a payout from that account to your shielded address and builds the intent that funds it. The browser checks the intent moves at most the held ZEC, only to that quote, on `intents.far`, then the one-time key signs it (ERC-191) and 1Click executes it. A refunded payout stays in the account and is retried.
- Before paying out, the one-time key signs 1Click in with an empty intent, which moves nothing, and the app reads the account's real ZEC balance. It pays out what is there, not what the swap reported, so a refunded or half-finished payout is neither paid twice nor stuck on a stale amount. If the balance can't be read, it falls back to the swap's amount.

**Bridge in (shielded ZEC → a private BNB pool note)**

1. 1Click quotes ZEC → exactly the BNB to deposit plus a little gas, paid to a fresh one-time BSC address (`EXACT_OUTPUT`).
2. NoirWallet pays the quote from its shielded balance. The app records the request before the wallet opens, so if the page reloads mid-payment it looks for the ZEC at 1Click instead of offering to pay again. A payment it didn't see, made before a reload or from another wallet, is picked up the same way.
3. The one-time key derives a one-time Privacy Pools account and deposits the BNB into the pool. If gas has risen since the quote, it deposits slightly less rather than fail, and never less than the pool minimum.
4. After the ASP approves it, **Private exit** has the relayer withdraw the note to any address you name, once the same anonymity gate is open.

**Pool deposits survive a crash.** Before a deposit is sent, the prepared note (including its deposit secret) is saved in the vault under `deposit/<transfer id>`, and the deposit is prepared only once per transfer. The deposit secret is what lets you ragequit a deposit the ASP rejects, and the pool's own note discovery can't recover it: it's encrypted to the ASP, not to you. So whenever notes are rediscovered, Underpass puts the saved secret back on the note. A bridge-out deposit you decline in your wallet is discarded; one stuck in "draft" can be checked against the ASP snapshot or discarded from its transfer page.

**Relayed withdrawals are sized and checked.** The relayer adds its fee on top of what the recipient gets, so spending a whole note asks for the note minus the fee (10 bps plus gas: 0.000081 BNB on a 0.02 BNB note on Dec 18, 2026, leaving about 81 gwei of change in the pool). Before relaying, Underpass checks the signed quote pays the right address, fits in the note, charges at most 3%, and has time left: fee commitments expire after about 60 seconds, so a slow 1Click quote or proof means quoting again. Private exit refuses a note whose deposit isn't in the ASP snapshot yet, and records the exit before relaying so a reload can't mistake it for an error. It refuses recipients with a public tie to the deposit (this browser's one-time addresses, the pool's contracts, the zero address) and contracts that may not accept BNB, and flags your connected wallet. A relay that errors without saying whether it went out gets 10 minutes to land before the exit can be tried again; a reverted one can be retried at once.

**Payouts can only land shielded.** A unified address can carry a transparent receiver next to its shielded ones, and a sender may pay any of them. So before quoting, Underpass decodes the user's address (ZIP 316, `packages/core/src/zcash-ua.ts`), drops its transparent receivers and pays the result: the same wallet owns the Sapling and Orchard receivers, so it still sees the ZEC. Transparent addresses are refused outright. The codec passes all 60 ZIP 316 test vectors, and its output matches the shielded-only address Zcash's `zcash_keys` library makes for the same account. 1Click quoted a payout to such a stripped address on Dec 18, 2026 (Q3). Bridge-in refunds use the same shielded-only address and fall back to NoirWallet's transparent address only if 1Click refuses it.

**Proofs run in a Web Worker.** Groth16 proving for deposits and withdrawals runs in `public/prover.worker.js`, built from `apps/web/src/lib/prover/prove.worker.ts` by `scripts/build-worker.mjs`, so the page stays responsive. Browsers without workers fall back to proving on the main thread.

Every transfer is a state machine (`packages/core/src/machine.ts`) persisted in an encrypted IndexedDB vault, so a reload resumes where it stopped. Each transfer page has a **privacy receipt** listing each public event the transfer has left so far and what an observer could pair it with. Events that haven't happened aren't listed, and the receipt says so in plain words when a step weakened the result: a ragequit, which is public, or an exit forced before the gate's 5 later deposits.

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

- **Timing and amount on a quiet pool.** The BNB pool saw about 0.77 deposits a day in Phase 1, so the gate typically waits about a week. A forced early exit is allowed but warned against.
- **The relayer withdrawal pairs with the 1Click payout** by timing. Neither names you; the pool is what breaks the link.
- **1Click calls go through `/api/1click`.** The function adds the partner key (`ONE_CLICK_API_KEY`, set in Netlify with the Functions scope) so the key never reaches browsers. It forwards only the endpoints the app uses and logs nothing, but it sees what 1Click sees.
- **Every 1Click quote is checked before funds move.** It must carry 1Click's ed25519 signature (key pinned in the SDK) and echo the exact request: assets, amount, recipient, refund address, slippage and confidentiality. A quote that fails either check is refused and nothing is sent. This proves the quote came from 1Click for this transfer; it can't prove 1Click itself will honour it.
- **Browser storage.** One-time keys live only in this browser's vault, encrypted with a key derived from the BSC wallet's signature. Clearing site data loses them, and with them any funds they hold, unless you downloaded an encrypted backup from Settings; the backup opens only with the same wallet. Smart-contract and MPC wallets that sign the same message differently each time can't reopen the vault, and the app says so instead of showing an empty history.
- **Recovering refunds.** If 1Click refunds a bridge out, or a bridge-in note is ragequit, the BNB lands on the transfer's one-time address. The transfer page asks for an address and sweeps it there. Sending it to the wallet you bridged from links the two publicly, so pick a fresh one.
- **One tab at a time per transfer.** Each transfer runs under a browser lock, so a second tab waits instead of making its own one-time key. Transfers from a one-time key are signed and saved before they're sent, so a reload or crash re-sends the same bytes rather than signing a second transfer.
- **Finishing needs the user.** Privacy Pools only accepts a withdrawal proof against the ASP's latest root, so the proof can't be made ahead of time, and any server that finished a bridge unattended would hold the keys. Underpass keeps keys in the browser and sends a push notification when the bridge is ready instead; the user taps it, unlocks, and the last step takes a few minutes.
- **The private-shard hold is unproven with funds.** 1Click accepts the one-time key's signed payout intent (open question 6, checked from an empty account), but no funded payout has run, so the hold is off unless a build sets `NEXT_PUBLIC_ENABLE_HOLD=true`. Without it, the relayer withdrawal pairs with the 1Click payout by timing, as above.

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

The landing page (`/`) stands alone. The app (`/app/*`) has a hamburger menu with: Bridge, Activity, Private exit, Pool, Privacy and Settings. A transfer's progress and receipt live at `/app/transfer?id=…`.

The landing page takes its direction from the Minta template on the Framer marketplace: a near-black page, a single beam of light through an underpass arch, large display type, mono labels in small pills, grain, and sections that rise into view as you scroll. Everything is rebuilt from scratch; no Minta or Framer assets are used. The app pages are terse on purpose: a bridge card, a timeline, a receipt and the transfer's links. The logo is original: an arch crossing from violet (public BNB Chain) to teal (shielded Zcash) over its own faint reflection, which together read as the U of Underpass.

## Repository layout

| Path              | What it holds                                                                                                                                         |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/web`        | Next.js app, exported as static files. wagmi, viem and RainbowKit for BNB Chain; the Privacy Pools v2 SDK, the 1Click SDK and the NoirWallet adapter. |
| `packages/core`   | Network config, env schema, the transfer state machine, the anonymity gate and 1Click quote bodies. No UI.                                            |
| `apps/push`       | Netlify Functions for ready notifications: the VAPID public key, subscribe and unsubscribe, and a scheduled pool tick every 15 minutes.               |
| `packages/probes` | The Phase 1 probes that answer the spec's open questions against live services.                                                                       |

## Setup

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

**Testnet can't bridge.** Privacy Pools has no BNB testnet deployment and 1Click serves no testnet chains, so a testnet build only exercises wallet connection, the vault and NoirWallet on Zcash testnet; the Bridge button says "Mainnet only". Every bridge test in this repo either runs against simulated services or on mainnet with real, small amounts. Testnet entries stay empty until a phase 1 probe confirms them. The app then disables the step and says why, rather than calling a guessed address. Everything network-specific lives in `packages/core/src/network.ts`.

## Checks

```bash
pnpm check
```

This runs formatting, typecheck, lint, tests and the static build, the same as CI.

## Build phases

| #   | Phase                                     | Status                                                                                   |
| --- | ----------------------------------------- | ---------------------------------------------------------------------------------------- |
| 0   | Foundation                                | Done                                                                                     |
| 1   | Day 1 probes                              | Done; Q4, Q5 and Q7 need funds                                                           |
| 2   | Wallets (BSC and NoirWallet)              | Done                                                                                     |
| 3   | Encrypted local vault                     | Done: key check, encrypted backup and restore                                            |
| 4   | Bridge state machine                      | Done: every transition tested, crash-safe resumes, cross-tab lock, refund sweep          |
| 5   | 1Click client                             | Done: signed, echo-checked quotes; timeouts, retries, plain errors                       |
| 6   | Privacy Pools deposit and notes           | Done: crash-safe deposits that keep the deposit secret; proving in a Web Worker          |
| 7   | Relayed withdrawal and anonymity-set gate | Done: whole-note sizing, checked fee quotes, crash-safe exit                             |
| 8   | Zcash payout                              | Done: shielded receivers only; transparent addresses refused                             |
| 9   | Bridge out, end to end                    | Code-complete; needs a funded run                                                        |
| 10  | Private-shard hold                        | Code-complete behind a flag; needs a funded run                                          |
| 11  | Bridge in                                 | Code-complete; needs a funded run                                                        |
| 12  | Private exit                              | Code-complete; needs a funded run                                                        |
| 13  | Receipt, UI, threat model                 | Done: live on Netlify; receipt built from what each transfer did                         |
| 14  | Demo and submission                       | Write-ups, checklist and video script in `docs/`; video, X post and funded runs need you |

## What still needs funds

- **Q4/Q5:** a 0.02 BNB deposit, to confirm the ASP approves a deposit and to measure how long it takes.
- **Bridge out:** one small run to confirm the shielded payout actually arrives at the stripped address (Q3 only proved the quote).
- **Bridge in:** one small run from NoirWallet, which also confirms the one-time pool account flow.
- **USDT:** one 11+ USDT bridge out, to confirm the ppUSDT deposit, the unwrap with the relayer's gas top-up, and the USDT forward to 1Click; and one exit as USDT through withdraw-and-swap.
- **Hold:** done on December 22, 2026: BNB into a Confidential Intents account, a signed release, and shielded ZEC delivered, all recorded in `docs/evidence/near-confidential-run.json`. A split release, which needs a hold of at least about 0.13 ZEC, has not been run with funds yet.

## License

MIT. See [LICENSE](LICENSE).

Dependency notes: the 1Click SDK is MIT, but some of its runtime dependencies are GPL-3.0, which applies to a distributed bundle. The NoirWallet adapter (`@rhea-finance/zcash-wallet-adapter`) has no license yet; its maintainers list it as pending.
