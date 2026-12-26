# How Underpass works, in detail

The README keeps the short version. This file has every step, what each service sees, the contracts, the NoirWallet integration, the networks and the checks.

## How it works

**Keep in Zcash (BNB → shielded ZEC)**

1. Your wallet deposits BNB into the pool (public).
2. The ASP reviews the deposit.
3. The anonymity wait holds the note until **the number of later deposits the user picked** (1 to 10, 1 to start) and **6 hours for each, up to 24,** have passed (`waitRule` in `packages/core/src/pool.ts`), counted from the ASP's public event snapshot.
4. A fresh one-time BSC key is made in the browser. The 0xbow relayer withdraws the note to it; your wallet signs nothing on-chain.
5. 1Click quotes BNB → ZEC for what arrived (refunds go back to the one-time address) and the one-time key forwards the BNB to the quote's deposit address.
6. 1Click pays ZEC straight to your shielded address.

**Optional: hold on NEAR's private shard** (on at underpass.linoxbt.tech; `NEXT_PUBLIC_ENABLE_HOLD=true` in a build)

- Instead of paying Zcash at once, the swap pays ZEC into a Confidential Intents account owned by the one-time key's EVM address.
- After a random 2–12 h wait, 1Click quotes a payout from that account to your shielded address and builds the intent that funds it. The browser checks the intent moves at most the held ZEC, only to that quote, on `intents.far`, then the one-time key signs it (ERC-191) and 1Click executes it. A refunded payout stays in the account and is retried.
- Before paying out, the one-time key signs 1Click in with an empty intent, which moves nothing, and the app reads the account's real ZEC balance. It pays out what is there, not what the swap reported, so a refunded or half-finished payout is neither paid twice nor stuck on a stale amount. If the balance can't be read, it falls back to the swap's amount.

**Bring back (shielded ZEC → a private BNB pool note)**

1. 1Click quotes ZEC → exactly the BNB to deposit plus a little gas, paid to a fresh one-time BSC address (`EXACT_OUTPUT`).
2. NoirWallet pays the quote from its shielded balance. The app records the request before the wallet opens, so if the page reloads mid-payment it looks for the ZEC at 1Click instead of offering to pay again. A payment it didn't see, made before a reload or from another wallet, is picked up the same way.
3. The one-time key derives a one-time Privacy Pools account and deposits the BNB into the pool. If gas has risen since the quote, it deposits slightly less rather than fail, and never less than the pool minimum.
4. After the ASP approves it, **Withdraw** has the relayer withdraw the note to any address you name, once the same anonymity wait is over.

**Pay people (one shielded payment, several exact payouts)**

1. 1Click quotes each person's exact payout (`EXACT_OUTPUT`, BNB or USDT on BNB Chain) from a Confidential Intents account owned by a fresh one-time key, and the app adds 3% for the rate to move, or 5% when payments are spread out. A list holds up to 30 people, and needs no BNB wallet: without one, the transfer is kept in a vault sealed by a key this browser makes and can't export (`apps/web/src/lib/device-vault.ts`), and moves into the wallet's vault when one is unlocked.
2. NoirWallet pays that sum once, from the shielded balance, into the account on NEAR's private shard.
3. For each person, the one-time key signs one intent that funds their payout; the browser checks the intent moves at most the held ZEC, only to that quote. Each person is paid by a 1Click solver, so none sees the payer or the others. On Fast, the default, every payout is quoted, saved, signed and sent at the same time (`payTogether` in `apps/web/src/lib/flows/group.ts`); a payout whose answer is lost keeps its quote and is never quoted again while that one could still settle. On Private a random 5 to 30 minutes passes before each person (`pickGroupGap` in `packages/core/src/group.ts`), because payments close together look like one payroll. When a Pocket holds enough, the list is paid from it and step 2 is skipped.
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
3. When the BNB lands, the receiver's device deposits it into the pool from a one-time pool account, as in a Bring back transfer. The payer never sees where the note goes after.

**Pool deposits survive a crash.** Before a deposit is sent, the prepared note (including its deposit secret) is saved in the vault under `deposit/<transfer id>`, and the deposit is prepared only once per transfer. The deposit secret is what lets you ragequit a deposit the ASP rejects, and the pool's own note discovery can't recover it: it's encrypted to the ASP, not to you. So whenever notes are rediscovered, Underpass puts the saved secret back on the note. A Keep in Zcash deposit you decline in your wallet is discarded; one stuck in "draft" can be checked against the ASP snapshot or discarded from its transfer page.

**Relayed withdrawals are sized and checked.** The relayer adds its fee on top of what the recipient gets, so spending a whole note asks for the note minus the fee (10 bps plus gas: 0.000081 BNB on a 0.02 BNB note on Dec 18, 2026, leaving about 81 gwei of change in the pool). Before relaying, Underpass checks the signed quote pays the right address, fits in the note, charges at most 3%, and has time left: fee commitments expire after about 60 seconds, so a slow 1Click quote or proof means quoting again. Withdraw refuses a note whose deposit isn't in the ASP snapshot yet, and records the exit before relaying so a reload can't mistake it for an error. It refuses recipients with a public tie to the deposit (this browser's one-time addresses, the pool's contracts, the zero address) and contracts that may not accept BNB, and flags your connected wallet. A relay that errors without saying whether it went out gets 10 minutes to land before the exit can be tried again; a reverted one can be retried at once.

**Payouts can only land shielded.** A unified address can carry a transparent receiver next to its shielded ones, and a sender may pay any of them. So before quoting, Underpass decodes the user's address (ZIP 316, `packages/core/src/zcash-ua.ts`), drops its transparent receivers and pays the result: the same wallet owns the Sapling and Orchard receivers, so it still sees the ZEC. Transparent addresses are refused outright. The codec passes the ZIP 316 test vectors, and its output matches the shielded-only address Zcash's `zcash_keys` library makes for the same account. 1Click quoted a payout to such a stripped address on Dec 18, 2026. Bring back refunds use the same shielded-only address and fall back to NoirWallet's transparent address only if 1Click refuses it.

**Proofs run in a Web Worker.** Groth16 proving for deposits and withdrawals runs in `public/prover.worker.js`, built from `apps/web/src/lib/prover/prove.worker.ts` by `scripts/build-worker.mjs`, so the page stays responsive. Browsers without workers fall back to proving on the main thread.

Every transfer is a state machine (`packages/core/src/machine.ts`) persisted in an encrypted IndexedDB vault, so a reload resumes where it stopped. Each transfer page has a **privacy receipt** listing each public event the transfer has left so far and what an observer could pair it with. Events that haven't happened aren't listed, and the receipt says so in plain words when a step weakened the result: a ragequit, which is public, or an exit forced before the wait's 5 later deposits.

## Threat model

| Hidden                                                 | Public                                                              |
| ------------------------------------------------------ | ------------------------------------------------------------------- |
| Which BSC wallet funds which Zcash wallet              | That your wallet deposited into Privacy Pools                       |
| Your Zcash balance and history                         | The relayer's withdrawal and the 1Click deposit and payout          |
| The swap's details on NEAR (confidential intents)      | Amounts on BNB Chain                                                |
| Which wallet owns a Bring back note (one-time account) | Your IP address, to the RPC, ASP, relayer, 1Click and the site host |

What each service sees, beyond what is public:

- **1Click**, and Underpass's `/api/1click` proxy on the way, see which one-time BSC address paid which Zcash address (Keep in Zcash), or which Zcash payment funded which one-time address (Bring back).
- **The 0xbow relayer** sees the withdrawal's recipient and your IP address, not who deposited.
- **The ASP** sees deposits, which are public anyway, and reviews them.
- **The BSC RPC and the site host** (Netlify) see your IP address and which pages and addresses your browser asks about.
- **The notification service** (only if you turn notifications on) sees that a device subscribed, when, from which IP address, and its push address. It sends every device the same public pool tick, so it never learns which deposit is yours.

Residual risks:

- **Timing and amount on a quiet pool.** The BNB pool took 32 deposits in the 30 days to Dec 23, 2026, about 1 a day, so waiting for 5 later deposits takes days. Waiting for 1 takes about a day and may leave a single other deposit between yours and its withdrawal. A forced early exit is allowed but warned against, and its receipt says so.
- **The relayer withdrawal pairs with the 1Click payout** by timing. Neither names you; the pool is what breaks the link.
- **1Click calls go through `/api/1click`.** The function adds the partner key (`ONE_CLICK_API_KEY`, set in Netlify with the Functions scope) so the key never reaches browsers. It forwards only the endpoints the app uses and logs nothing, but it sees what 1Click sees.
- **Every 1Click quote is checked before funds move.** It must carry 1Click's ed25519 signature (key pinned in the SDK) and echo the exact request: assets, amount, recipient, refund address, slippage and confidentiality. A quote that fails either check is refused and nothing is sent. This proves the quote came from 1Click for this transfer; it can't prove 1Click itself will honour it. 1Click's signature covers the amounts and addresses but not the `confidentiality` field, so that field is checked only as an echo, first in the quote and again in 1Click's status once the swap runs. Both are 1Click's word: no on-chain proof shows a swap ran confidentially.
- **Dynamic is reached only when the wallet list is opened.** It loads then, or on load to reconnect the last wallet, which asks Dynamic's server nothing (`apps/web/src/lib/dynamic.ts`, `dynamic-client.ts`). Its server sees the visitor's IP address and that they use Underpass. Its usage logs are off, and wallets connect without its sign-in and with `connect()` on the wallet itself, so no request carries the wallet's address. Its email wallets are off: they sign the same message differently each time, and the vault key is made from a signature.
- **Notification watches on the device.** With notifications on, the browser keeps each waiting deposit's time and rounded size outside the vault, so the service worker can read them while the vault is locked. Someone with the device could match them to the public deposits and find the depositing wallet. A watch is removed once its transfer leaves the waiting step.
- **Unlock for the tab.** The two unlock signatures are kept in the tab's sessionStorage so a reload doesn't ask again. Closing the tab, Lock or switching wallets clears them. Code running on the page could already read the unlocked keys in memory.
- **Browser storage.** One-time keys live only in this browser's vault, encrypted with a key derived from the BSC wallet's signature. Clearing site data loses them, and with them any funds they hold, unless you downloaded an encrypted backup from Settings; the backup opens only with the same wallet. Smart-contract and MPC wallets that sign the same message differently each time can't reopen the vault, and the app says so instead of showing an empty history.
- **Recovering refunds.** If 1Click refunds a Keep in Zcash transfer, or a Bring back note is ragequit, the BNB lands on the transfer's one-time address. The transfer page asks for an address and sweeps it there. Sending it to the wallet you sent from links the two publicly, so pick a fresh one.
- **One tab at a time per transfer.** Each transfer runs under a browser lock, so a second tab waits instead of making its own one-time key. Transfers from a one-time key are signed and saved before they're sent, so a reload or crash re-sends the same bytes rather than signing a second transfer.
- **Finishing needs the user.** Privacy Pools only accepts a withdrawal proof against the ASP's latest root, so the proof can't be made ahead of time, and any server that finished a transfer unattended would hold the keys. Underpass keeps keys in the browser and sends a push notification when the transfer is ready instead; the user taps it, unlocks, and the last step takes a few minutes.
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

Underpass talks to NoirWallet through `@rhea-finance/zcash-wallet-adapter` (pinned at 0.2.14).

1. **Provider.** `apps/web/src/lib/zcash.tsx` creates a `NoirZcashWalletAdapter` for the build's Zcash network and wraps the app in the adapter's `WalletProvider` (`apps/web/src/app/providers.tsx`). Adapters are created only in the browser, since the extension injects `window.noirwallet`.
2. **Connect.** `connect("noir-zcash-wallet")` asks the extension for its accounts. The header shows the shielded address with a menu to copy it or disconnect (`apps/web/src/components/app/wallets.tsx`), and the Keep card shows the wallet's shielded balance from `getBalance()`.
3. **Keep in Zcash.** The connected wallet's `shieldedAddress` is the default recipient. Before quoting, `shieldedPayoutAddress` (`packages/core/src/zcash.ts`) drops any transparent receiver, so the payout can only land shielded.
4. **Bring back.** `signAndSendTransaction({ to, amount, fundingSource: "shielded" })` pays the 1Click quote from the shielded balance (`apps/web/src/lib/flows/in.ts`). The request is saved first, so a reload while the wallet is open can't lead to paying twice.

To try it: install NoirWallet, open the app, and choose **Connect NoirWallet** in the header or on the Keep page.

## Pages

The landing page (`/`) and the recorded payment (`/replay`) stand alone and load no wallet code, and their links into the app don't prefetch it. The app (`/app/*`) has a hamburger menu with: Keep, Spend, Activity, Withdraw, Trace and Settings. Spend pays people from shielded ZEC. The Pocket is filled and shown on Spend, which pays from it when it holds enough, and is also a choice on Keep's Bring back side. Withdraw is in the menu and opens from Activity, and Pool, Privacy and Status are sections of Trace. A transfer's progress and receipt live at `/app/transfer?id=…`.

The landing page takes its direction from the Minta template on the Framer marketplace: a near-black page, a single beam of light through an underpass arch, large display type, mono labels in small pills, grain, and sections that rise into view as you scroll. Everything is rebuilt from scratch; no Minta or Framer assets are used. The app pages are terse on purpose: a Keep card, a timeline, a receipt and the transfer's links. The logo is original: an arch crossing from violet (public BNB Chain) to teal (shielded Zcash) over its own faint reflection, which together read as the U of Underpass.

## Repository layout

| Path            | What it holds                                                                                                                                            |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/web`      | Next.js app, exported as static files. wagmi, viem and Dynamic for BNB Chain; the Privacy Pools v2 SDK, the 1Click SDK and the NoirWallet adapter.       |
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

| Part                | Mainnet                  | Testnet                  |
| ------------------- | ------------------------ | ------------------------ |
| BNB Chain           | Chain 56                 | Chain 97                 |
| Privacy Pools v2    | 0xbow's BNB deployment   | None confirmed yet       |
| NEAR Intents 1Click | Yes                      | None confirmed           |
| Zcash               | Mainnet (`t1` addresses) | Testnet (`tm` addresses) |

**Testnet can't run transfers.** Privacy Pools has no BNB testnet deployment and 1Click serves no testnet chains, so a testnet build only exercises wallet connection, the vault and NoirWallet on Zcash testnet; the main button says "Mainnet only". Every transfe test in this repo either runs against simulated services or on mainnet with real, small amounts. Testnet entries stay empty until a live check confirms them. The app then disables the step and says why, rather than calling a guessed address. Everything network-specific lives in `packages/core/src/network.ts`.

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

Rechecks every VERIFIED claim in `evidence/claims.json` from BNB Chain, the ASP snapshot, NearBlocks and Blockchair, and checks that the README's results block is exactly what the claims render to. `--offline` skips the network checks.

```bash
pnpm refusals
```

Runs the frozen set of bad inputs (`evidence/frozen/refusals.json`) through the app's own checks: transparent Zcash addresses, tampered 1Click quotes, payout intents, relayer quotes and exit addresses. `--without-signature` runs it again with 1Click's signature check off, to show which tampered quotes only the signature stops.

```bash
pnpm readme
```

Rewrites the README's results block from `evidence/claims.json`. Nobody edits it by hand.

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
