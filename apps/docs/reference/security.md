# Security

<p class="lead">What Underpass protects, how, and what it trusts.</p>

::: warning New software
Underpass is new and has not had an external audit. Use amounts you can afford to have delayed or lose.
:::

## Keys

- **Your wallets' keys** never reach Underpass. You sign in your BNB wallet and in NoirWallet.
- **The vault key** is derived from a signature your BNB wallet makes over a fixed message. The signature is normalised (low-s, v ignored) so the same wallet gives the same key on every visit, then fed through HKDF to make an AES-GCM-256 key. The key stays in memory. So a reload in the same tab doesn't ask again, the vault signature is kept sealed: the tab gets a random AES-GCM key made non-extractable, kept in IndexedDB under a random id in the tab's sessionStorage, and the signature encrypted under it sits in sessionStorage. Neither half reads as the signature, and closing the tab drops one half. Lock or another wallet removes both; a key a closed tab left behind is deleted after 12 hours. A script running in the page can still ask the browser to decrypt it, so press Lock before you leave a device you share.
- **The pool signature is never kept.** It yields the keys to every note, past and future, and can't be revoked. After a reload the vault opens without asking, and the wallet is asked for the pool signature again when a transfer needs the pool. Builds before Dec 24 kept both signatures in sessionStorage as plain text; the app deletes those on load.
- **Lock stops work in flight.** A step that was running when you press Lock can no longer write to the vault, and 1Click session tokens for held ZEC are forgotten.
- **One-time BNB keys** are random, made for a single transfer, and stored only in the encrypted vault. You can export one from its transfer page.
- **The pool account** is derived from a second signature and stored in the vault.

## Checks Underpass makes

| Check                                                                                                                                | Why                                                                      |
| ------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------ |
| 1Click quotes are verified by their ed25519 signature, and the quote's echo must match the request                                   | A tampered quote can't change the amount, asset or recipient             |
| Zcash payout addresses must have a Sapling or Orchard receiver; transparent receivers are removed                                    | ZEC never lands on a public address                                      |
| Relayer fee quotes are checked against the amount before signing                                                                     | A relayer can't take more than the quoted fee                            |
| Transactions from one-time keys are signed and saved before sending                                                                  | A resume re-sends the same transaction, so nothing is paid twice         |
| One Web Lock per transfer                                                                                                            | Two tabs can't send the same step                                        |
| Your own deposits don't count toward the anonymity wait's crowd                                                                      | Your other transfers can't end the wait on a crowd of one                |
| Held ZEC counts only when wrapped by 1Click's ZEC minter (`imt:51e8f9…`)                                                             | A look-alike token credited to the hold account can't be signed          |
| A Keep in Zcash transfer's swap must clear a rate floor set when you started                                                         | A much worse rate waits for your OK instead of running                   |
| A USDT exit's minimum must be LI.FI's estimate less 1% (plus 0.1% rounding), and the estimate within 3% of Chainlink's BNB/USD price | LI.FI sets the on-chain floor; a bad quote can't set it low              |
| One-time keys sign at no more than 5 gwei, and a plain send at no more than 100,000 gas                                              | A wrong or hostile RPC can't spend the address's BNB on fees             |
| The payout intent a one-time key signs may hold only the fields Underpass expects, each key once, and a 32-byte nonce                | A payload that reads one way to Underpass and another to NEAR is refused |

## Site security

The site is served with:

- a Content Security Policy that only allows scripts from the site itself, plus each page's own inline scripts by their SHA-256 hashes (computed at build time), so an injected script doesn't run; and network requests only to the hosts the app uses: the BNB Chain RPCs, the ASP and relayer, NEAR's RPC, the circuit mirrors and the wallet connectors;
- `frame-ancestors 'none'` and `X-Frame-Options: DENY`, so it can't be framed;
- HSTS for a year, including subdomains (not on the browsers' preload list);
- `Referrer-Policy: no-referrer`.

The functions under `/api` send their own headers, since the site's headers don't reach them: `nosniff`, `no-referrer`, `X-Frame-Options: DENY`, HSTS, and a policy of `default-src 'none'`.

## What you trust

| Party                    | Trusted to                           | If it misbehaves                                                                                                                                                                                                                                                                                                           |
| ------------------------ | ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0xbow ASP                | Review deposits fairly               | It can delay or decline; ragequit returns your BNB                                                                                                                                                                                                                                                                         |
| 0xbow relayer            | Submit your withdrawal               | It can refuse; it can't redirect funds, the proof fixes the recipient                                                                                                                                                                                                                                                      |
| NEAR Intents 1Click      | Complete the swap                    | It can refund; it can't change a signed quote                                                                                                                                                                                                                                                                              |
| Underpass's 1Click proxy | Pass calls through unchanged         | It sees quote contents and your IP, as 1Click does; it can't change a signed quote either                                                                                                                                                                                                                                  |
| Underpass's LI.FI proxy  | Pass swap quotes through unchanged   | It sees a USDT exit's recipient and amount and your IP; the SDK checks the signed routing, so it can't redirect the swap. Underpass also holds LI.FI's estimate to within 3% of Chainlink's price and its minimum to 1% under the estimate                                                                                 |
| Chainlink BNB/USD feed   | Report the BNB price                 | A wrong price could refuse a fair USDT exit, or allow one up to 3% worse than the wrong price. Read on the read RPC; it names no amount                                                                                                                                                                                    |
| BNB Chain RPCs           | Answer reads honestly                | They see your IP and what you query                                                                                                                                                                                                                                                                                        |
| Netlify                  | Serve the site unmodified            | A changed site could steal keys; check the source on GitHub                                                                                                                                                                                                                                                                |
| Notification service     | Send the public pool tick            | It can stay silent or send a wrong tick; the app still checks the pool itself before acting                                                                                                                                                                                                                                |
| MetaMask SDK relay       | Relay connections to MetaMask Mobile | metamask-sdk.api.cx.metamask.io is contacted only when you connect MetaMask through its SDK (the mobile app, or the QR code). It sees your IP and that you use Underpass, and carries the encrypted session; it never sees your keys                                                                                       |
| Reown (WalletConnect)    | Relay wallet connections             | Its servers (api.web3modal.org, pulse.walletconnect.org) are contacted only once you open WalletConnect in the wallet list, or on load if it was the last wallet you used. From then on Reown sees your IP and that you use Underpass. It never sees your keys, and an extension wallet's signatures don't pass through it |

## Known limits

- **Several services see your IP address.** BNB Chain RPCs, the ASP, the relayer, 1Click (through Underpass's proxy), Reown and the site host each see it. 0xbow runs both the ASP and the relayer, so it sees your IP when your browser checks a deposit's approval and again when the withdrawal is relayed, and can match the two. Underpass does not route through a mixnet such as Nym; use a VPN or Tor if you need to hide your IP from them. The Trace page looks up whatever wallet and Zcash transaction you type on a public BNB Chain node and on Blockchair, so they see what you checked and your IP; Underpass keeps no record of it.
- **1Click's quote signature doesn't cover the confidentiality level.** The SDK's `verifyQuoteSignature` signs the assets, amount, recipient, refund address and deadline, not `confidentiality`. Underpass checks that the quote echoes `advanced`, but that echo is unsigned, so whoever can change 1Click's answer in transit (1Click itself, or the site's proxy to it) could downgrade a swap to `public` unnoticed until it runs. After a swap, Underpass reads 1Click's status, which reports the level the swap ran at; the README's `advanced` result comes from that status.
- **Unlock signatures aren't tied to the site's domain (accepted).** A phishing site that got you to sign the same two messages could open your vault and pool account. Binding them to the domain would change every derived key and lock existing users out of their notes, so Underpass keeps the messages as they are. Sign them only on underpass.linoxbt.tech.
- **USDT deposits are checked before you sign.** The deposit must go to the pinned ppUSDT router with no BNB attached, take at most the USDT you entered, approve only the USDT token, and produce a note you own with a deposit secret, so it can be ragequit. A relayed ppUSDT withdrawal must name the pinned router as its processor and keep at most 0.1% unwrap slippage.
- **USDT exit quotes go through this site.** LI.FI quotes for withdraw-and-swap go through `/api/lifi`, which forwards only same-chain BNB Chain quote and status lookups, keeps your IP from LI.FI, and logs nothing. The Privacy Pools SDK checks that the relayer's signed routing pays your recipient in USDT and matches the swap calldata, and the transaction reverts if the swap pays less than the quoted minimum. LI.FI sets that minimum, so Underpass refuses a quote whose minimum is more than 1.1% under its estimate, or whose estimate is more than 3% from Chainlink's BNB/USD price, and quotes again.
- **1Click calls go through this site.** The partner key stays on the server (`/api/1click`), so it isn't in the site's code. The proxy forwards only the calls the app makes, in the shape the app makes them: a quote must have exactly the fields the app sends, with the app's deposit, refund and recipient types, `advanced` confidentiality and at most 1% slippage. It refuses quotes that add app fees and requests from other sites' pages, and always answers as plain JSON. Dry quotes (estimates) go to 1Click without the partner key; only quotes that open a deposit address carry it. It logs nothing and stores nothing, but like 1Click it sees each quote's addresses and your IP.
- **Anyone can still call the proxies the way the app does.** The same-site check reads a browser header that a script outside a browser can set. What bounds such use is a per-IP rate limit and a daily budget per call type for the whole site (for example 6,000 quotes a day); past the budget the proxy answers 429 until midnight UTC, for everyone. The counter is approximate: two calls at the same moment can both be counted once.
- **RPC split.** One-time addresses and pool reads go to the read RPC (publicnode); your wallet's own reads go to BNB's dataseed, then dRPC, and never fall back to the read RPC. Your own pool account is split by method: its event queries, which name only the pool contract and a block range, go to publicnode, the only free BNB RPC that serves them; every read that names your wallet (contract calls from it, its deposit receipts) goes to the wallet's providers. Publicnode still sees your IP address fetching pool events. For a full split, set `NEXT_PUBLIC_BSC_WALLET_RPC_URL` to a wallet-side RPC that serves `eth_getLogs`, and add its host to the CSP.
- **Device storage.** Ready-notification watches sit unencrypted in this browser so the service worker can read them while the vault is locked. They are filed under a random id kept in the vault, not under your wallet address, and hold the hour after each deposit, its size rounded up to two figures and a count of your own later deposits, not exact times or amounts. The vault's record names (not their contents) are readable on the device, and they start with your BNB address. The wallet libraries keep their own records in plain text too: wagmi remembers the connected BNB address, and a Zcash wallet connected through WalletConnect leaves its session, with your Zcash address, in this browser's storage. Someone with your device can read both and link them. A pay-link payment you made keeps its deposit address on your device until the page sees it delivered. Clear the site's data in the browser to remove them.
- **The notification store has limits.** It holds at most 5,000 devices, at most 3,500 from one push service, and takes at most 200 new ones an hour. When it is full, a new device replaces one that hasn't renewed this week; if every device renewed this week, new ones wait.
- **The anonymity wait counts from the ASP's snapshot.** Underpass doesn't yet check the counted deposits against the chain: the free RPCs it uses refuse log reads more than about a day back. A wrong snapshot could end the wait early; the random delay after it still applies.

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
