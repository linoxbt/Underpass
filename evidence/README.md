# Evidence

Everything a number in the README stands on. `claims.json` lists each claim with its value, the file it comes from, the command that checks it, and whether it is VERIFIED. The README's results block is generated from it (`pnpm readme`) and `pnpm verify` fails if the two differ. `pnpm verify` rechecks every VERIFIED claim from public data; see [verify.md](verify.md).

| Path                               | What it holds                                                                                                                                                                                                 |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `claims.json`                      | Every claim, the headline number, and the result of each test gate                                                                                                                                            |
| `chain/bridge-out/`                | A real bridge out through the live app, Dec 18–22, 2026, from the project owner's own wallet: deposit, relayed withdrawal, forward, the NEAR swap and the shielded Zcash payout, one file per step (VERIFIED) |
| `frozen/refusals.json`             | 45 inputs (37 bad, 8 good) and the answer each of the app's checks must give. Written before its first run; two amendments are logged inside it with their reasons                                            |
| `frozen/receipts.json`             | The Dec 22 test transactions, fixed by hash. Written on Dec 23, 2026, after those runs; its sha256 is a claim                                                                                                 |
| `chain/bsc-pool-deposit.json`      | The live app's 0.02 BNB test deposit from a throwaway wallet, still waiting for its gate (VERIFIED)                                                                                                           |
| `chain/bsc-direct-swap.json`       | The baseline: BNB sent straight from a one-time wallet to 1Click, no pool (VERIFIED)                                                                                                                          |
| `chain/near-private-shard.json`    | The NEAR intents and transactions of the Dec 22 private-shard run (VERIFIED)                                                                                                                                  |
| `chain/zcash-shielded-payout.json` | That run's shielded ZEC payout (VERIFIED)                                                                                                                                                                     |
| `baseline/sender-candidates.json`  | How many wallets each route can be traced to: 1 for the direct swap                                                                                                                                           |
| `runs/`                            | One record per run of a gate, a live test, the refusal set or the hourly NEAR status, pass or fail. Never edited or deleted                                                                                   |
| `sponsor-pr.md`                    | Problems found in sponsors' tools and how Underpass works around them                                                                                                                                         |

## Claim to file

| Claim                            | Status     | File                                                                 | Checked by                                                                       |
| -------------------------------- | ---------- | -------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `crowd_at_deposit`               | VERIFIED   | `chain/bsc-pool-deposit.json`                                        | rechecked from the ASP snapshot                                                  |
| `pool_deposit`                   | VERIFIED   | `chain/bsc-pool-deposit.json`                                        | rechecked on BNB Chain                                                           |
| `baseline_sender_candidates`     | VERIFIED   | `chain/bsc-direct-swap.json`                                         | rechecked on BNB Chain                                                           |
| `direct_swap`                    | VERIFIED   | `chain/bsc-direct-swap.json`                                         | rechecked on BNB Chain                                                           |
| `shielded_payout`                | VERIFIED   | `chain/zcash-shielded-payout.json`                                   | rechecked on Blockchair                                                          |
| `private_shard_hold`             | VERIFIED   | `chain/near-private-shard.json`                                      | rechecked on NearBlocks                                                          |
| `near_status_runs`               | VERIFIED   | `runs/2026-12-23T09-20-32Z-near-health-PARTIAL.json`                 | run record                                                                       |
| `private_shard_up`               | VERIFIED   | `runs/2026-12-23T09-20-32Z-near-health-PARTIAL.json`                 | run record                                                                       |
| `bridge_out_unlinked` (headline) | VERIFIED   | `chain/bridge-out/2-withdrawal.json`                                 | rechecked on BNB Chain                                                           |
| `bridge_out_crowd_at_deposit`    | VERIFIED   | `chain/bridge-out/1-deposit.json`                                    | rechecked from the ASP snapshot                                                  |
| `bridge_out_deposits_between`    | VERIFIED   | `chain/bridge-out/2-withdrawal.json`                                 | rechecked from the ASP snapshot                                                  |
| `bridge_out_candidates`          | VERIFIED   | `chain/bridge-out/2-withdrawal.json`                                 | rechecked from the ASP snapshot                                                  |
| `bridge_out_same_size`           | VERIFIED   | `chain/bridge-out/2-withdrawal.json`                                 | rechecked from the ASP snapshot                                                  |
| `bridge_out_forward`             | VERIFIED   | `chain/bridge-out/3-forward.json`                                    | rechecked on BNB Chain                                                           |
| `bridge_out_near`                | VERIFIED   | `chain/bridge-out/4-near.json`                                       | rechecked on NearBlocks                                                          |
| `bridge_out_payout`              | VERIFIED   | `chain/bridge-out/5-zcash.json`                                      | rechecked on Blockchair                                                          |
| `test_deposit_unlinked`          | UNVERIFIED | `baseline/sender-candidates.json`                                    | the test deposit has not been withdrawn yet; its anonymity gate is still waiting |
| `unit_tests`                     | VERIFIED   | `runs/2026-12-23T08-31-unit-PASS.json`                               | run record                                                                       |
| `frozen_set`                     | VERIFIED   | `frozen/receipts.json`                                               | file hash                                                                        |
| `refusals`                       | VERIFIED   | `runs/2026-12-23T09-20-14-449Z-refusals-PASS.json`                   | run record                                                                       |
| `refusal_set`                    | VERIFIED   | `frozen/refusals.json`                                               | file hash                                                                        |
| `signature_only`                 | VERIFIED   | `runs/2026-12-23T09-20-16-232Z-refusals-without-signature-FAIL.json` | run record                                                                       |
| `early_failures`                 | VERIFIED   | `runs/2026-12-22T09-09-browser-bridge-FAIL.json`                     | files in `runs/`                                                                 |

## Privacy rule

The real bridge out in `chain/bridge-out/` was made from the project owner's own wallet and is published with the owner's consent. Publishing its deposit next to its withdrawal links that one transfer in public; that is the cost of showing it. Every other receipt comes from a throwaway wallet. No Zcash recipient address is published anywhere: the 1Click status record in `chain/bridge-out/3-forward.json` leaves the recipient out.
