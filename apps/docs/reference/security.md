# Security

<p class="lead">What Underpass protects, how, and what it trusts.</p>

::: warning New software
Underpass is new and has not had an external audit. Use amounts you can afford to have delayed or lose.
:::

## Keys

- **Your wallets' keys** never reach Underpass. You sign in your BNB wallet and in NoirWallet.
- **The vault key** is derived from a signature your BNB wallet makes over a fixed message. The signature is normalised (low-s, v ignored) so the same wallet gives the same key on every visit, then fed through HKDF to make an AES-GCM-256 key. The key stays in memory. So a reload in the same tab does not ask again, the two unlock signatures are kept in that tab's sessionStorage; Lock, another wallet or closing the tab clears them. They are plain text there: the pool signature alone is enough to spend your notes, a browser that restores sessions can write sessionStorage to disk, and an extension that can read the page can read it. Press Lock before you leave a device you share.
- **One-time BNB keys** are random, made for a single transfer, and stored only in the encrypted vault. You can export one from its transfer page.
- **The pool account** is derived from a second signature and stored in the vault.

## Checks Underpass makes

| Check                                                                                              | Why                                                              |
| -------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| 1Click quotes are verified by their ed25519 signature, and the quote's echo must match the request | A tampered quote can't change the amount, asset or recipient     |
| Zcash payout addresses must have a Sapling or Orchard receiver; transparent receivers are removed  | ZEC never lands on a public address                              |
| Relayer fee quotes are checked against the amount before signing                                   | A relayer can't take more than the quoted fee                    |
| Transactions from one-time keys are signed and saved before sending                                | A resume re-sends the same transaction, so nothing is paid twice |
| One Web Lock per transfer                                                                          | Two tabs can't send the same step                                |
| Your own deposits don't count toward the anonymity wait's crowd                                    | Your other transfers can't end the wait on a crowd of one        |
| Held ZEC counts only when wrapped by 1Click's ZEC minter (`imt:51e8f9…`)                           | A look-alike token credited to the hold account can't be signed  |
| A Keep in Zcash transfer's swap must clear a rate floor set when you started                       | A much worse rate waits for your OK instead of running           |

## Site security

The site is served with:

- a Content Security Policy that only allows scripts from the site itself, plus each page's own inline scripts by their SHA-256 hashes (computed at build time), so an injected script doesn't run; and network requests only to the hosts the app uses: the BNB Chain RPCs, the ASP and relayer, NEAR's RPC, the circuit mirrors and the wallet connectors;
- `frame-ancestors 'none'` and `X-Frame-Options: DENY`, so it can't be framed;
- HSTS for a year;
- `Referrer-Policy: no-referrer`.

## What you trust

| Party                    | Trusted to                         | If it misbehaves                                                                                                                                                                                                                                                                                                           |
| ------------------------ | ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0xbow ASP                | Review deposits fairly             | It can delay or decline; ragequit returns your BNB                                                                                                                                                                                                                                                                         |
| 0xbow relayer            | Submit your withdrawal             | It can refuse; it can't redirect funds, the proof fixes the recipient                                                                                                                                                                                                                                                      |
| NEAR Intents 1Click      | Complete the swap                  | It can refund; it can't change a signed quote                                                                                                                                                                                                                                                                              |
| Underpass's 1Click proxy | Pass calls through unchanged       | It sees quote contents and your IP, as 1Click does; it can't change a signed quote either                                                                                                                                                                                                                                  |
| Underpass's LI.FI proxy  | Pass swap quotes through unchanged | It sees a USDT exit's recipient and amount and your IP; the SDK checks the signed routing, so it can't redirect the swap                                                                                                                                                                                                   |
| BNB Chain RPCs           | Answer reads honestly              | They see your IP and what you query                                                                                                                                                                                                                                                                                        |
| Netlify                  | Serve the site unmodified          | A changed site could steal keys; check the source on GitHub                                                                                                                                                                                                                                                                |
| Notification service     | Send the public pool tick          | It can stay silent or send a wrong tick; the app still checks the pool itself before acting                                                                                                                                                                                                                                |
| Reown (WalletConnect)    | Relay wallet connections           | Its servers (api.web3modal.org, pulse.walletconnect.org) are contacted only once you open WalletConnect in the wallet list, or on load if it was the last wallet you used. From then on Reown sees your IP and that you use Underpass. It never sees your keys, and an extension wallet's signatures don't pass through it |

## Known limits

- **Several services see your IP address.** BNB Chain RPCs, the ASP, the relayer, 1Click (through Underpass's proxy), Reown and the site host each see it. 0xbow runs both the ASP and the relayer, so it sees your IP when your browser checks a deposit's approval and again when the withdrawal is relayed, and can match the two. Underpass does not route through a mixnet such as Nym; use a VPN or Tor if you need to hide your IP from them. The Trace page looks up whatever wallet and Zcash transaction you type on a public BNB Chain node and on Blockchair, so they see what you checked and your IP; Underpass keeps no record of it.
- **1Click's quote signature doesn't cover the confidentiality level.** The SDK's `verifyQuoteSignature` signs the assets, amount, recipient, refund address and deadline, not `confidentiality`. Underpass checks that the quote echoes `advanced`, but that echo is unsigned, so whoever can change 1Click's answer in transit (1Click itself, or the site's proxy to it) could downgrade a swap to `public` unnoticed until it runs. After a swap, Underpass reads 1Click's status, which reports the level the swap ran at; the README's `advanced` result comes from that status.
- **Unlock signatures aren't tied to the site's domain (accepted).** A phishing site that got you to sign the same two messages could open your vault and pool account. Binding them to the domain would change every derived key and lock existing users out of their notes, so Underpass keeps the messages as they are. Sign them only on underpass.linoxbt.tech.
- **USDT deposits are checked before you sign.** The deposit must go to the pinned ppUSDT router with no BNB attached, take at most the USDT you entered, approve only the USDT token, and produce a note you own with a deposit secret, so it can be ragequit. A relayed ppUSDT withdrawal must name the pinned router as its processor and keep at most 0.1% unwrap slippage.
- **USDT exit quotes go through this site.** LI.FI quotes for withdraw-and-swap go through `/api/lifi`, which forwards only same-chain BNB Chain quote and status lookups, keeps your IP from LI.FI, and logs nothing. The Privacy Pools SDK checks that the relayer's signed routing pays your recipient in USDT and matches the swap calldata, and the transaction reverts if the swap pays less than the quoted minimum.
- **1Click calls go through this site.** The partner key stays on the server (`/api/1click`), so it isn't in the site's code. The proxy forwards only the calls the app makes, refuses requests from other sites' pages and quotes that add app fees, and always answers as plain JSON. It logs nothing and stores nothing, but like 1Click it sees each quote's addresses and your IP. A script outside a browser can still call it the way the app does; the rate limit bounds that.
- **RPC split.** One-time addresses and pool reads go to the read RPC (publicnode); your wallet's own reads go to BNB's dataseed, then dRPC, and never fall back to the read RPC. Your own pool account is split by method: its event queries, which name only the pool contract and a block range, go to publicnode, the only free BNB RPC that serves them; every read that names your wallet (contract calls from it, its deposit receipts) goes to the wallet's providers. Publicnode still sees your IP address fetching pool events. For a full split, set `NEXT_PUBLIC_BSC_WALLET_RPC_URL` to a wallet-side RPC that serves `eth_getLogs`, and add its host to the CSP.
- **Device storage.** Ready-notification watches sit unencrypted in this browser so the service worker can read them while the vault is locked. They are filed under a random id kept in the vault, not under your wallet address. The vault's record names (not their contents) are readable on the device, and they start with your BNB address. The wallet libraries keep their own records in plain text too: wagmi remembers the connected BNB address, and a Zcash wallet connected through WalletConnect leaves its session, with your Zcash address, in this browser's storage. Someone with your device can read both and link them. A pay-link payment you made keeps its deposit address on your device until the page sees it delivered. Clear the site's data in the browser to remove them.

## Known dependency advisories

`pnpm audit --prod` lists advisories in packages the app pulls in through its wallet adapters. The ones with a fix inside the version their parent asks for are overridden in `pnpm-workspace.yaml`. These remain in the browser bundle's dependency tree:

- **bigint-buffer** (via Solana's token library, inside the Rhea Zcash adapter's cross-chain SDK): no fixed version exists. The overflow needs a too-short buffer passed to `toBigIntLE`. Underpass's own code makes no Solana calls.
- **zod 3.22.4** (via WalletConnect's AppKit wallet code): the fix is zod 4, which AppKit 1.7 doesn't take. The memory use needs an oversized collection in data AppKit validates.
- **decode-uri-component 0.2.2** (via WalletConnect's query-string): the fix is ESM-only, which query-string 7 can't load. The slowdown needs a crafted URI string.
- **elliptic 6.6.1** (via the Privacy Pools SDK's circomlibjs and ethers 5): no fixed version exists. Underpass signs with viem, not with this library.
- **css-what** (via RainbowKit's vanilla-extract): the fix is a major version vanilla-extract doesn't take. The slowdown needs a crafted CSS selector; RainbowKit's are fixed at build time.
- **uuid, valibot and stream-json** (via the Rhea Zcash adapter's Solana and perps SDKs): the fixes are major versions those SDKs don't take. Underpass makes no Solana or perps calls, so the affected functions don't run.

The rest reach only `packages/live`, the test harness, which never ships.

## Reporting a problem

Open an issue on [GitHub](https://github.com/linoxbt/underpass/issues). For anything that could put funds at risk, ask for a private channel in the issue without giving details.
