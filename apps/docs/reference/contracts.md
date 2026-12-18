# Contracts and services

<p class="lead">Every contract and service Underpass talks to on mainnet.</p>

## Privacy Pools v2 on BNB Chain

BNB Chain mainnet, chain ID 56.

| Contract      | Address                                                                                                                |
| ------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Entrypoint    | [`0xca1e072236D231130059eeA6Bfceb7F4e9a1F0C3`](https://bscscan.com/address/0xca1e072236D231130059eeA6Bfceb7F4e9a1F0C3) |
| PoolVault     | [`0x0Eb42804BF897662aF851370eaeAdcDBEC1b97ed`](https://bscscan.com/address/0x0Eb42804BF897662aF851370eaeAdcDBEC1b97ed) |
| Keystore      | [`0x6E463391c79b7e1A88eF26E0B023f9A6C9938a71`](https://bscscan.com/address/0x6E463391c79b7e1A88eF26E0B023f9A6C9938a71) |
| Relay         | [`0x01a8Fa4dbb60187aD8d3c3d08E7Fb8C14198A461`](https://bscscan.com/address/0x01a8Fa4dbb60187aD8d3c3d08E7Fb8C14198A461) |
| RelaySwaps    | [`0xd0395c08DD8eA7671a7A65bDca8E473e8E8260a8`](https://bscscan.com/address/0xd0395c08DD8eA7671a7A65bDca8E473e8E8260a8) |
| Router        | [`0x9929Ad2Edc2E0B5D59C3f5b2910812D0c8b84E16`](https://bscscan.com/address/0x9929Ad2Edc2E0B5D59C3f5b2910812D0c8b84E16) |
| ASP registry  | [`0x259C0BEa1d783c202509BD3b2688d23b8AEf58B0`](https://bscscan.com/address/0x259C0BEa1d783c202509BD3b2688d23b8AEf58B0) |
| Access router | [`0x40a6bC296D87f71Ab31Ca3Bfb50513441fBD5160`](https://bscscan.com/address/0x40a6bC296D87f71Ab31Ca3Bfb50513441fBD5160) |

Native BNB deposits use the asset address `0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE`. The minimum deposit is 0.02 BNB.

## Services

| Service                  | Endpoint                                                | Used for                                          |
| ------------------------ | ------------------------------------------------------- | ------------------------------------------------- |
| 0xbow ASP                | `https://api-v2.0xbow.io`                               | Deposit snapshot and review status                |
| 0xbow relayer            | `https://relayer-v2-prod-149184580131.us-east1.run.app` | Fee quotes and relayed withdrawals                |
| NEAR Intents 1Click      | `https://1click.chaindefuser.com`                       | Signed swap quotes, `confidentiality: "advanced"` |
| Confidential Intents     | Verifier `intents.far`                                  | Optional delay on NEAR's private shard            |
| BNB Chain RPC (one-time) | `https://bsc-rpc.publicnode.com` by default             | One-time addresses and public pool reads          |
| BNB Chain RPC (wallet)   | `https://bsc-dataseed.bnbchain.org` by default          | Your wallet's connection                          |

## Zcash

| Item             | Value                                                                  |
| ---------------- | ---------------------------------------------------------------------- |
| Network          | Zcash mainnet                                                          |
| Payout receivers | Sapling and Orchard only. Transparent receivers are removed (ZIP 316). |
| Wallet           | NoirWallet, through `@rhea-finance/zcash-wallet-adapter` 0.2.12        |

## Testnet

A testnet build (`NEXT_PUBLIC_NETWORK=testnet`, BNB Chain chain 97) covers wallets, the vault and Zcash shielding. Privacy Pools and 1Click have no confirmed testnet deployment, so the bridge itself runs on mainnet only; the testnet app says so instead of calling a guessed address.
