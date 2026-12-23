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

| Check              | What it recomputes                                                                                                                                                                                                                    |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `bsc-tx`           | Fetches the transaction and its receipt and compares status, sender, recipient, value and block with `evidence/chain/*.json`                                                                                                          |
| `pool-crowd`       | Counts native BNB deposits in the ASP snapshot made before a deposit's block                                                                                                                                                          |
| `pool-between`     | Counts native BNB deposits that entered the pool between the bridge's deposit and its withdrawal                                                                                                                                      |
| `pool-candidates`  | Finds the withdrawal in the snapshot's transacts with the recorded amounts, then counts earlier deposits large enough to fund it (or of one exact size)                                                                               |
| `shared-addresses` | Reads the withdrawal's receipt for the address it paid, checks that address has no code and sent only the forward, and counts how many of the relayer, recipient, forward sender and 1Click deposit address are the depositing wallet |
| `near-txs`         | Looks up each NEAR transaction on NearBlocks and compares signer, receiver, method and success                                                                                                                                        |
| `zcash-tx`         | Looks up the Zcash transaction on Blockchair and compares its block and the value it moved into the shielded pool                                                                                                                     |
| `direct-sender`    | Confirms the baseline's sender is a plain wallet (no code) that paid the 1Click deposit address directly: one candidate                                                                                                               |
| `json`             | Reads a number from a run record, such as the unit-test count                                                                                                                                                                         |
| `sha256`           | Hashes a frozen file (`evidence/frozen/receipts.json`, `evidence/frozen/refusals.json`)                                                                                                                                               |
| `glob-count`       | Counts run records in `evidence/runs/`                                                                                                                                                                                                |

Last, it renders the README's results block from `claims.json` and fails if the README holds anything else.

Any mismatch prints FAIL and the command exits 1. Claims marked UNVERIFIED are listed as SKIP and never counted.

## Output on Dec 23, 2026

```
PASS  crowd_at_deposit: 116 earlier deposits
PASS  pool_deposit: 20000000000000000 wei (0.02 BNB)
PASS  baseline_sender_candidates: 1 wallet
PASS  direct_swap: 14976650000000000 wei (0.01497665 BNB)
PASS  shielded_payout: 1040171 zatoshis (0.01040171 ZEC)
PASS  private_shard_hold: 4 transactions
PASS  near_status_runs: 37 runs (33 all green, 4 with 1Click quoting down)
PASS  private_shard_up: 37 of 37 runs
PASS  bridge_out_unlinked: 0 of 4 addresses (relayer, one-time recipient, forward sender, 1Click deposit address)
PASS  bridge_out_crowd_at_deposit: 111 earlier deposits
PASS  bridge_out_deposits_between: 7 deposits
PASS  bridge_out_candidates: 119 deposits
PASS  bridge_out_same_size: 40 deposits
PASS  bridge_out_forward: 19916900000000000 wei (0.0199169 BNB)
PASS  bridge_out_near: 4 transactions
PASS  bridge_out_payout: 1427297 zatoshis (0.01427297 ZEC)
SKIP  test_deposit_unlinked: UNVERIFIED (the test deposit has not been withdrawn yet; its anonymity gate is still waiting)
PASS  unit_tests: 1319 tests in 49 files
PASS  frozen_set: 91a4c9086612bd6909ed6d718843461a23a6275045c8bfe34c30a210dc99804b sha256
PASS  refusals: 37 of 37 refused for the right reason; 8 of 8 good inputs accepted
PASS  refusal_set: 375240f8ff85c49a57dca24501d166d8d3d60a614fe4030a33f4eebf28b15749 sha256
PASS  signature_only: 2 of 37
PASS  early_failures: 3 runs
PASS  readme: results block matches evidence/claims.json

23 passed, 0 failed, 1 skipped
exit 0
```

To see it fail, change `crowd_at_deposit.value` in `claims.json` to 117 and run it again: `FAIL crowd_at_deposit: expected 117, got 116`, exit 1. Two more tampers were tried on Dec 23 and caught: recording the relayer as the depositing wallet gives `FAIL bridge_out_unlinked: expected 0, got 1`, and changing one digit of the withdrawal's recipient gives `FAIL bridge_out_unlinked: no log in the withdrawal pays 0x4587…b07e`. Editing a number in the README's results block by hand gives `FAIL readme`.

## Not verified

| Claim                   | Why not                                                                                                                                                                                                                         |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `test_deposit_unlinked` | The throwaway test deposit (Dec 22) has not been withdrawn yet. It waits for the pool's gate: 24 hours and 5 later deposits, then a random 1–12 hours. The end-to-end bridge that is shown is the owner's own (`bridge_out_*`). |
