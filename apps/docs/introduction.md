# Introduction

<p class="lead">Underpass keeps BNB earnings as shielded Zcash, and brings them back to BNB Chain, without linking the two wallets. Nobody watching either chain can tell which BNB wallet funds which Zcash wallet.</p>

## What Underpass does

Most cross-chain transfers are transparent: anyone can see that the wallet that sent funds on one chain is the wallet that received them on the other. Underpass breaks that link. It joins three systems that already exist and are already used:

| System                                      | Role in Underpass                                                                                                 |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| **Privacy Pools v2** by 0xbow, on BNB Chain | Breaks the link between your BNB wallet and the funds that leave it.                                              |
| **NEAR Intents 1Click**                     | Swaps BNB and ZEC with confidential intents, so the swap is not published on NEAR.                                |
| **Zcash's shielded pool**                   | Receives Keep in Zcash payouts directly and pays for Bring back transfers, so amounts and parties stay encrypted. |

<span class="pill public">BNB Chain</span> is the public side. <span class="pill shielded">Zcash</span> is the shielded side. The pool in between is where the trail ends.

## What stays private, and what doesn't

That a transfer happened is public. Who is on each side is not.

| Hidden                                    | Public                                                      |
| ----------------------------------------- | ----------------------------------------------------------- |
| Which BNB wallet funds which Zcash wallet | That your wallet deposited into Privacy Pools               |
| Your Zcash balance and history            | The relayer's withdrawal, and the swap's deposit and payout |
| The swap's details on NEAR                | Amounts on BNB Chain                                        |
| Which wallet owns a Bring back note       | Your IP address, to the services your browser talks to      |

Read the full [privacy model](/privacy/model) before you move a meaningful amount.

## No server holds your funds

Underpass runs in your browser. There is no account and no database, and no Underpass server ever holds keys or funds. A few small functions sit beside the site: a relay that adds the 1Click partner key to quote and status requests, a USDT exit quote relay, pool statistics, and optional ready notifications. The relays see your IP address and the addresses in the requests they forward ([what each service sees](/privacy/model#what-each-service-sees)).

- Every key is made and kept in your browser, encrypted with a key derived from your wallet's signature.
- Every transaction is signed in your browser or your wallet.
- Funds are only ever in your wallet, in the Privacy Pools contracts, with 1Click during a swap, or on a one-time address that only your browser controls.

::: warning Your browser holds the keys
Clearing this site's data in your browser deletes the one-time keys that may hold funds mid-transfer. [Download an encrypted backup](/guides/recovery#back-up-your-vault) from Settings before you start a transfer you care about.
:::

## Who it is for

- **People holding BNB** who want to move value into shielded ZEC without publishing which Zcash wallet is theirs.
- **Zcash users** who want BNB on BNB Chain at an address that has no public link to their Zcash wallet.
- **Hackathon judges and developers** who want to see how Privacy Pools, NEAR Intents and Zcash fit together. Start with [Architecture](/reference/architecture).

## Status

Underpass runs on BNB Chain mainnet and Zcash mainnet. It is new software. The full flows are built and tested in simulation, and the first funded mainnet transfers are under way. Start with small amounts.

## Next steps

<div class="cards">
  <a class="card" href="/docs/how-it-works"><strong>How Underpass works</strong><span class="card-body">The path your funds take, step by step.</span></a>
  <a class="card" href="/docs/quickstart"><strong>Quickstart</strong><span class="card-body">Your first transfer in a few minutes of clicks.</span></a>
</div>
