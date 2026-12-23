# Evidence

Everything a number in the README stands on. `claims.json` lists each claim with its value, the file it comes from, the command that checks it, and whether it is VERIFIED. Only VERIFIED claims appear in the README. `pnpm verify` rechecks them; see [verify.md](verify.md).

| Path                               | What it holds                                                                                                               |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `claims.json`                      | Every claim, the headline number, and the result of each test gate                                                          |
| `frozen/receipts.json`             | The transactions the claims are about, fixed by hash. Written on Dec 23, 2026, after the Dec 22 runs; its sha256 is a claim |
| `chain/bsc-pool-deposit.json`      | The live app's 0.02 BNB test deposit into Privacy Pools, from a throwaway wallet (VERIFIED)                                 |
| `chain/bsc-direct-swap.json`       | The baseline: BNB sent straight from a one-time wallet to 1Click, no pool (VERIFIED)                                        |
| `chain/near-private-shard.json`    | The NEAR intents and transactions of the Dec 22 private-shard run (VERIFIED)                                                |
| `chain/zcash-shielded-payout.json` | That run's shielded ZEC payout; the recipient is withheld (VERIFIED)                                                        |
| `baseline/sender-candidates.json`  | How many wallets each route can be traced to: 1 for the direct swap, 117 at deposit for the pool                            |
| `runs/`                            | One record per run of a gate or a live test, pass or fail. Never edited or deleted                                          |
| `sponsor-pr.md`                    | Problems found in sponsors' tools and how Underpass works around them                                                       |

## Claim to file

| Claim                         | Status     | Source                                                             |
| ----------------------------- | ---------- | ------------------------------------------------------------------ |
| `crowd_at_deposit` (headline) | VERIFIED   | `baseline/sender-candidates.json`, rechecked from the ASP snapshot |
| `pool_deposit`                | VERIFIED   | `chain/bsc-pool-deposit.json`, rechecked on BNB Chain              |
| `baseline_sender_candidates`  | VERIFIED   | `baseline/sender-candidates.json`, rechecked on BNB Chain          |
| `direct_swap`                 | VERIFIED   | `chain/bsc-direct-swap.json`, rechecked on BNB Chain               |
| `unit_tests`                  | VERIFIED   | `runs/2026-12-23T08-31-unit-PASS.json`                             |
| `frozen_set`                  | VERIFIED   | `frozen/receipts.json`                                             |
| `early_failures`              | VERIFIED   | `runs/2026-12-22T*-FAIL.json`                                      |
| `shielded_payout`             | VERIFIED   | `chain/zcash-shielded-payout.json`                                 |
| `private_shard_hold`          | VERIFIED   | `chain/near-private-shard.json`                                    |
| `payout_unlinked`             | UNVERIFIED | Not withdrawn yet                                                  |

## Privacy rule

Receipts come only from throwaway wallets. The owner's own bridge (Dec 22) is not published: showing its deposit next to its payout would publish the link Underpass exists to hide. Zcash recipients are withheld.
