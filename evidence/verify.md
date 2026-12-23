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

| Check           | What it recomputes                                                                                                           |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `bsc-tx`        | Fetches the transaction and its receipt and compares status, sender, recipient, value and block with `evidence/chain/*.json` |
| `pool-crowd`    | Counts native BNB deposits in the ASP snapshot made before the test deposit's block                                          |
| `direct-sender` | Confirms the baseline's sender is a plain wallet (no code) that paid the 1Click deposit address directly: one candidate      |
| `json`          | Reads a number from a run record, such as the unit-test count                                                                |
| `sha256`        | Hashes `evidence/frozen/receipts.json`                                                                                       |
| `glob-count`    | Counts run records in `evidence/runs/`                                                                                       |

Any mismatch prints FAIL and the command exits 1. Claims marked UNVERIFIED are listed as SKIP and never counted.

## Output on Dec 23, 2026

```
PASS  crowd_at_deposit: 116 earlier deposits
PASS  pool_deposit: 20000000000000000 wei (0.02 BNB)
PASS  baseline_sender_candidates: 1 wallet
PASS  direct_swap: 14976650000000000 wei (0.01497665 BNB)
PASS  shielded_payout: 1040171 zatoshis (0.01040171 ZEC)
PASS  private_shard_hold: 4 transactions
SKIP  payout_unlinked: UNVERIFIED (the test deposit has not been withdrawn yet)
PASS  unit_tests: 1319 tests in 49 files
PASS  frozen_set: 91a4c9086612bd6909ed6d718843461a23a6275045c8bfe34c30a210dc99804b sha256
PASS  early_failures: 3 runs

9 passed, 0 failed, 1 skipped
exit 0
```

To see it fail, change `crowd_at_deposit.value` in `claims.json` to 117 and run it again: `FAIL crowd_at_deposit: expected 117, got 116`, exit 1.

## Not verified

| Claim             | Why not                                                                                                                             |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `payout_unlinked` | The test deposit has not been withdrawn yet. It waits for the pool's gate: 24 hours and 5 later deposits, then a random 1–12 hours. |
