# Architecture

<p class="lead">Underpass has no server of its own. It is a static site that runs every step in your browser and talks to public services directly.</p>

## Components

| Part    | Where             | What it does                                                                                            |
| ------- | ----------------- | ------------------------------------------------------------------------------------------------------- |
| Web app | `apps/web`        | Next.js static export. Wallets, the bridge, activity, the pool and private exits.                       |
| Core    | `packages/core`   | Network settings, the transfer state machine, the anonymity gate, 1Click quote bodies. No browser code. |
| Probes  | `packages/probes` | Scripts that checked the spec's open questions against the live services.                               |
| Docs    | `apps/docs`       | This site.                                                                                              |

## How a transfer runs

1. You start a transfer on the Bridge page. Underpass writes it to your vault as a **draft** before anything is signed.
2. A runner in the page picks up every unfinished transfer. For each one it calls the step for the transfer's current stage.
3. A step does one thing: send a transaction, read a status, ask for a quote. It returns the new state, how long to wait, and a line of status text.
4. The new state is saved to the vault before the next step runs.
5. The state machine in `packages/core/src/machine.ts` decides which moves are legal. A step can't jump to a stage the machine doesn't allow.

Only one tab works on a transfer at a time. Underpass takes a Web Lock named after the transfer; another tab shows "Another Underpass tab is working on this transfer".

## Where things live

| Data                          | Stored          | Protected by                                    |
| ----------------------------- | --------------- | ----------------------------------------------- |
| Transfers and their history   | IndexedDB vault | AES-GCM-256                                     |
| One-time BNB keys             | IndexedDB vault | AES-GCM-256                                     |
| Pool account (notes, secrets) | IndexedDB vault | AES-GCM-256                                     |
| Vault key                     | Memory only     | Derived from your wallet signature through HKDF |
| Last Zcash wallet used        | localStorage    | Not secret: a wallet name                       |

Nothing is sent to an Underpass server, because there isn't one. Clearing site data removes the vault, so keep an encrypted backup from the **Settings** menu.

## Proving

Withdrawal proofs are made in a Web Worker so the page stays responsive. The circuit files are served from the Underpass site itself rather than a third-party CDN, and cached after the first load. If the worker can't start, proving falls back to the main thread.

## Network access

| Traffic                        | Goes to                                                 |
| ------------------------------ | ------------------------------------------------------- |
| Your wallet's reads and writes | BNB Chain RPC (wallet), with a fallback                 |
| One-time addresses             | BNB Chain RPC (one-time), kept apart from your wallet's |
| Deposit list and review status | 0xbow ASP                                               |
| Withdrawals                    | 0xbow relayer                                           |
| Swaps                          | NEAR Intents 1Click                                     |
| Zcash payments                 | NoirWallet, in its own extension or app                 |

Requests retry five times with growing pauses, then try the fallback RPC.
