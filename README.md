# Underpass

A privacy bridge between BNB Chain and shielded Zcash. **Nobody can tell which BSC wallet funds which Zcash wallet.**

That a bridge happened is still public. Underpass hides who is on each side by joining three systems:

1. **Privacy Pools v2** on BNB Chain breaks the link between your BSC wallet and the funds that leave it.
2. **NEAR Intents 1Click** swaps BNB for ZEC, with Confidential Intents keeping the swap itself off public NEAR.
3. **Zcash shielding** puts the ZEC into a shielded address through a one-time t-address, so your NoirWallet t-address never appears in a bridge.

No Underpass server holds keys or funds. The app is a static site; everything signs in your browser.

> Status: phase 0 of 15 (foundation). Bridging does not work yet.

## Repository layout

| Path            | What it holds                                                                                       |
| --------------- | --------------------------------------------------------------------------------------------------- |
| `apps/web`      | Next.js app, exported as static files. wagmi, viem and RainbowKit for BNB Chain.                    |
| `packages/core` | Per-network config (chains, contract addresses, API endpoints), env schema and shared types. No UI. |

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

## Networks

Each build serves one network, chosen by `NEXT_PUBLIC_NETWORK`. It defaults to `testnet`, so a build that forgets the setting can't move real funds. Set `mainnet` for production.

| Part                          | Mainnet                  | Testnet                  |
| ----------------------------- | ------------------------ | ------------------------ |
| BNB Chain                     | Chain 56                 | Chain 97                 |
| Privacy Pools v2              | 0xbow's BNB deployment   | None confirmed yet       |
| NEAR Intents 1Click           | Yes                      | None confirmed           |
| Zcash                         | Mainnet (`t1` addresses) | Testnet (`tm` addresses) |
| NoirWallet over WalletConnect | Yes                      | No (mainnet-only)        |

So testnet covers wallets, local state and Zcash shielding, while the full bridge runs end to end on mainnet only. Testnet entries stay empty until a phase 1 probe confirms them. The app then disables the step and says why, rather than calling a guessed address. Everything network-specific lives in `packages/core/src/network.ts`.

## Checks

```bash
pnpm check
```

This runs formatting, typecheck, lint, tests and the static build, the same as CI.

## Build phases

| #   | Phase                                     | #   | Phase                                          |
| --- | ----------------------------------------- | --- | ---------------------------------------------- |
| 0   | Foundation                                | 8   | Zcash one-time t-address and shielding         |
| 1   | Day 1 probes                              | 9   | Bridge out, end to end                         |
| 2   | Wallets (BSC and NoirWallet)              | 10  | Private-shard hold (if open question 6 passes) |
| 3   | Encrypted local vault                     | 11  | Bridge in                                      |
| 4   | Bridge state machine                      | 12  | Private exit                                   |
| 5   | 1Click client                             | 13  | Receipt, UI, threat model, deploy              |
| 6   | Privacy Pools deposit and notes           | 14  | Demo and submission                            |
| 7   | Relayed withdrawal and anonymity-set gate |     |                                                |

## License

MIT. See [LICENSE](LICENSE).
