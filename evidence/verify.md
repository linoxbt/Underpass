# Verify

Needs Node 22.12 or newer and nothing else: no wallet, no key, no account. It reads BNB Chain mainnet over public RPCs (bsc-dataseed.bnbchain.org, then bsc-rpc.publicnode.com), the ASP's public event snapshot (api-v2.0xbow.io), and the NearBlocks and Blockchair APIs for the NEAR and Zcash transactions.

```bash
pnpm verify
```

Or without installing anything:

```bash
node scripts/verify.mjs
```

`--offline` runs only the checks that read files in this repo.

For each claim in `claims.json` marked VERIFIED, it recomputes the value and compares it with the one written down:

| Check                 | What it recomputes                                                                                                                                                                                                                                                                                                                                                                                                                     |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `bsc-tx`              | Fetches the transaction and its receipt and compares status, sender, recipient, value and block with `evidence/chain/*.json`                                                                                                                                                                                                                                                                                                           |
| `pool-crowd`          | Counts native BNB deposits in the ASP snapshot made before a deposit's block                                                                                                                                                                                                                                                                                                                                                           |
| `pool-between`        | Counts native BNB deposits that entered the pool between the bridge's deposit and its withdrawal                                                                                                                                                                                                                                                                                                                                       |
| `pool-candidates`     | Finds the withdrawal in the snapshot's transacts with the recorded amounts, then counts earlier deposits large enough to fund it (or of one exact size)                                                                                                                                                                                                                                                                                |
| `shared-addresses`    | Reads all three transactions from the chain: the deposit went into the pool's entrypoint with the recorded value, before the withdrawal; the withdrawal paid the recipient in a log from the relay contract; the recipient has no code and sent only the forward, to the recorded 1Click deposit address. Counts how many of the distinct payout-path addresses (relayer, recipient, 1Click deposit address) are the depositing wallet |
| `relayed-withdrawals` | Reads each recorded withdrawal: sent by the pool's relayer to its relay contract, succeeded, and that contract's log pays the recorded address. Adds up the BNB paid                                                                                                                                                                                                                                                                   |
| `near-txs`            | Looks up each NEAR transaction on NearBlocks and compares signer, receiver, method and success                                                                                                                                                                                                                                                                                                                                         |
| `zcash-tx`            | Looks up the Zcash transaction on Blockchair and compares its block, then reads the value it moved into the shielded pool or its count of transparent inputs                                                                                                                                                                                                                                                                           |
| `zcash-paid`          | Looks up the Zcash transaction on Blockchair and compares its block, then reads what it paid to the recorded 1Click deposit address                                                                                                                                                                                                                                                                                                    |
| `direct-sender`       | Confirms the baseline's sender is a plain wallet (no code) that paid the 1Click deposit address directly: one candidate                                                                                                                                                                                                                                                                                                                |
| `bep20-transfers`     | Reads each recorded BNB Chain payout's receipt and checks it moved exactly the recorded USDT amount to the recorded payee                                                                                                                                                                                                                                                                                                              |
| `gap-minutes`         | Whole minutes between a Zcash payment's time on Blockchair and the first payout's BNB Chain block                                                                                                                                                                                                                                                                                                                                      |
| `pool-window`         | Counts native BNB deposits in the ASP snapshot between two fixed dates, for the pool's deposit rate                                                                                                                                                                                                                                                                                                                                    |
| `json`                | Reads a value from a record in this repo, such as the unit-test count or what 1Click's status said when it was recorded                                                                                                                                                                                                                                                                                                                |
| `sha256`              | Hashes a frozen file (`evidence/frozen/receipts.json`, `evidence/frozen/refusals.json`)                                                                                                                                                                                                                                                                                                                                                |
| `glob-count`          | Counts run records in `evidence/runs/`                                                                                                                                                                                                                                                                                                                                                                                                 |

Last, it renders the README's results block from `claims.json` and fails if the README holds anything else.

Any mismatch prints FAIL and the command exits 1. Claims marked UNVERIFIED are listed as SKIP and never counted.

## Output on Dec 26, 2026

The last online run, `NODE_USE_ENV_PROXY=1 node scripts/verify.mjs`, exit code 0 (the variable only makes Node use this sandbox's proxy; elsewhere `pnpm verify` is enough):

```
PASS  crowd_at_deposit: 116 earlier deposits (from public data)
PASS  pool_deposit: 20000000000000000 wei (0.02 BNB) (from public data)
PASS  baseline_sender_candidates: 1 wallet (from public data)
PASS  direct_swap: 14976650000000000 wei (0.01497665 BNB) (from public data)
PASS  shielded_payout: 1040171 zatoshis (0.01040171 ZEC) (from public data)
PASS  private_shard_hold: 4 transactions (from public data)
PASS  near_status_runs: 37 runs (33 all green; 4 with a failure, in 2 outages: Dec 22 10:23 and Dec 23 08:23 with its two reruns) (from a file in this repo)
PASS  private_shard_up: 37 of 37 runs (from a file in this repo)
PASS  bridge_out_unlinked: 0 of 3 addresses on the payout path (relayer, one-time address, 1Click deposit address) (from public data)
PASS  bridge_out_deposit: 20000000000000000 wei (0.02 BNB) (from public data)
PASS  bridge_out_crowd_at_deposit: 111 earlier deposits (from public data)
PASS  bridge_out_deposits_between: 7 deposits (from public data)
PASS  bridge_out_candidates: 72 deposits (from public data)
PASS  bridge_out_same_size: 29 deposits (from public data)
PASS  bridge_out_exited: 47 deposits (from public data)
PASS  bridge_out_forward: 19916900000000000 wei (0.0199169 BNB) (from public data)
PASS  bridge_out_near: 4 transactions (from public data)
PASS  bridge_out_confidential: advanced confidentiality (from a file in this repo)
PASS  bridge_out_delivered: 1415297 zatoshis (0.01415297 ZEC) (from a file in this repo)
PASS  bridge_out_payout: 1427297 zatoshis (0.01427297 ZEC) (from public data)
PASS  test_deposit_unlinked: 0 of 3 addresses on that path (relayer, one-time address, 1Click deposit address) (from public data)
PASS  test_deposits_between: 7 deposits (from public data)
PASS  test_swap_recipient: CONFIDENTIAL_INTENTS recipient type: a private account on NEAR's private shard, not a Zcash address (from a file in this repo)
PASS  test_payout: 1200738 zatoshis (0.01200738 ZEC) (from public data)
PASS  test_hold_minutes: 629 minutes (10 h 29 min) (from public data)
PASS  unit_tests: 1813 tests in 73 files (from a file in this repo)
PASS  frozen_set: 91a4c9086612bd6909ed6d718843461a23a6275045c8bfe34c30a210dc99804b sha256 (from a file in this repo)
PASS  refusals: 37 of 37 refused for the right reason; 8 of 8 good inputs accepted (from a file in this repo)
PASS  refusal_set: 375240f8ff85c49a57dca24501d166d8d3d60a614fe4030a33f4eebf28b15749 sha256 (from a file in this repo)
PASS  signature_only: 2 of 37 (from a file in this repo)
PASS  early_failures: 3 runs (from a file in this repo)
PASS  pool_deposits_30d: 32 deposits (about 1 a day) (from public data)
PASS  pool_deposits_7d: 13 deposits (about 1.9 a day) (from public data)
PASS  pay_link_paid: 1190392 zatoshis (0.01190392 ZEC) (from public data)
PASS  pay_link_transparent_inputs: 0 inputs (from public data)
PASS  pay_link_deposited: 20000000000000000 wei (0.02 BNB) (from public data)
PASS  invoices_paid: 2499376 zatoshis (0.02499376 ZEC) (from public data)
PASS  invoices_transparent_inputs: 0 inputs (from public data)
PASS  invoice_first_deposited: 20000000000000000 wei (0.02 BNB) (from public data)
PASS  invoice_second_deposited: 20000000000000000 wei (0.02 BNB) (from public data)
PASS  group_paid: 1.00, 2.00, 3.00 USDT, to three addresses, from one NoirWallet payment (from public data)
PASS  pocket_payout_seconds: 28 seconds; the other two took 27 (from a file in this repo)
PASS  pocket_pool_paid: 1400000 zatoshis (0.014 ZEC) (from public data)
PASS  pocket_pool_transparent_inputs: 0 inputs (from public data)
PASS  pocket_pool_deposited: 20000000000000000 wei (0.02 BNB) (from public data)
PASS  pocket_pool_minutes: 127 minutes (2 h 7 min) (from public data)
SKIP  usdt_pay_in: UNVERIFIED (it is built and unit-tested; no funded run has paid in with USDT)
SKIP  standard_wait: UNVERIFIED (it is built and unit-tested; no funded transfer has used it yet)
SKIP  fast_group: UNVERIFIED (it is built and unit-tested; the funded payments so far went one after another)
SKIP  split_keep: UNVERIFIED (it is built and unit-tested; the one deposit made to be split was withdrawn whole on Dec 26, before any part left)
PASS  browser_pocket_transparent_inputs: 0 inputs (spent from the shielded pool) (from public data)
PASS  browser_hold_in_transparent_inputs: 0 inputs (from public data)
PASS  browser_pocket_paid: 1500000 zatoshis (0.015 ZEC) (from public data)
PASS  browser_hold_in_paid: 1329954 zatoshis (0.01329954 ZEC) (from public data)
PASS  browser_hold_in_released: 20000000000000000 wei (0.02 BNB) (from public data)
PASS  browser_hold_in_minutes: 414 minutes (6 h 54 min) (from public data)
PASS  browser_shield: 3546400 zatoshis (from public data)
PASS  browser_bridge_out_deposit: 20000000000000000 wei (0.02 BNB) (from public data)
PASS  pocket_wait_minutes: 62 minutes (from public data)
PASS  pocket_returned: 596277 zatoshis (0.00596277 ZEC) (from a file in this repo)
PASS  withdraw_run: 139433000000000000 wei (0.139433 BNB) (from public data)
PASS  readme: headline and results table match evidence/claims.json

58 passed, 0 failed, 4 skipped
```

## Not verified

| Claim           | Why not                                                                                                                                  |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `usdt_pay_in`   | It is built and unit-tested; no funded run has paid in with USDT.                                                                        |
| `standard_wait` | A Keep that leaves after the number of later deposits its user picked: built and unit-tested, no funded transfer has used it yet.        |
| `fast_group`    | A Fast payment that pays everyone at once, up to 30 addresses: built and unit-tested; the funded payments so far went one after another. |
| `split_keep`    | A deposit to be split in two entered the pool on Dec 25 and is waiting; no part has been withdrawn.                                      |
