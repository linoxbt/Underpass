# Security

<p class="lead">What Underpass protects, how, and what it trusts.</p>

::: warning New software
Underpass is new and has not had an external audit. Use amounts you can afford to have delayed or lose.
:::

## Keys

- **Your wallets' keys** never reach Underpass. You sign in your BNB wallet and in NoirWallet.
- **The vault key** is derived from a signature your BNB wallet makes over a fixed message. The signature is normalised (low-s, v ignored) so the same wallet gives the same key on every visit, then fed through HKDF to make an AES-GCM-256 key. The key stays in memory and is dropped when you lock or close the tab.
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

## Site security

The site is served with:

- a Content Security Policy that only allows scripts from the site itself (`'unsafe-inline'` is needed by Next's static export);
- `frame-ancestors 'none'` and `X-Frame-Options: DENY`, so it can't be framed;
- HSTS for a year;
- `Referrer-Policy: no-referrer`.

## What you trust

| Party                | Trusted to                | If it misbehaves                                                                            |
| -------------------- | ------------------------- | ------------------------------------------------------------------------------------------- |
| 0xbow ASP            | Review deposits fairly    | It can delay or decline; ragequit returns your BNB                                          |
| 0xbow relayer        | Submit your withdrawal    | It can refuse; it can't redirect funds, the proof fixes the recipient                       |
| NEAR Intents 1Click  | Complete the swap         | It can refund; it can't change a signed quote                                               |
| BNB Chain RPCs       | Answer reads honestly     | They see your IP and what you query                                                         |
| Netlify              | Serve the site unmodified | A changed site could steal keys; check the source on GitHub                                 |
| Notification service | Send the public pool tick | It can stay silent or send a wrong tick; the app still checks the pool itself before acting |

## Known limits

- The two unlock signatures aren't tied to the site's domain. Changing that would lock existing accounts out of their notes.
- The 1Click key is public in the site's code and has no origin restriction.
- Free public RPCs sometimes refuse requests. For a fully separate wallet RPC, set your own in `NEXT_PUBLIC_BSC_WALLET_RPC_URL`.

## Reporting a problem

Open an issue on [GitHub](https://github.com/linoxbt/underpass/issues). For anything that could put funds at risk, ask for a private channel in the issue without giving details.
