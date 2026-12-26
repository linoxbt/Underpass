# Timings

<p class="lead">How long each stage takes, what sets the time, and whether anything can change it.</p>

## Keep in Zcash

| Stage                | Typical                                                       | Upper bound               | Set by                                     |
| -------------------- | ------------------------------------------------------------- | ------------------------- | ------------------------------------------ |
| Depositing           | Under a minute                                                | Wallet and gas            | BNB Chain                                  |
| Checking             | Under an hour                                                 | 7 days                    | 0xbow's ASP                                |
| Waiting for 1        | 7 hours at least; about a day at December 2026 pool activity  | Depends on the pool       | 6 h, 1 later deposit and a random 1–6 h    |
| Waiting for 5        | 25 hours at least; 3 to 7 days at December 2026 pool activity | Depends on the pool       | 24 h, 5 later deposits and a random 1–12 h |
| Getting a swap quote | Seconds                                                       | —                         | 1Click                                     |
| Withdrawing          | 1 to 2 minutes                                                | 10 minutes before a retry | 0xbow's relayer                            |
| Swapping             | 3 to 8 minutes                                                | Until refund              | 1Click and Zcash confirmations             |
| Optional delay (off) | 2 to 12 hours                                                 | 12 hours                  | Underpass                                  |

ASP review and the anonymity wait run at the same time. The wait's hours count from the deposit, so a one-hour review is hidden inside it.

## Bring back

| Stage           | Typical                               | Set by               |
| --------------- | ------------------------------------- | -------------------- |
| Waiting for ZEC | A few minutes                         | NoirWallet and Zcash |
| Swapping        | 5 to 10 minutes                       | 1Click               |
| Depositing      | Under a minute                        | BNB Chain            |
| Checking        | Under an hour                         | 0xbow's ASP          |
| In the pool     | Until you exit                        | You                  |
| Withdraw        | 1 to 2 minutes, once the wait is over | 0xbow's relayer      |

A Bring back quote on Dec 18, 2026 estimated about 7.6 minutes from payment to BNB on the one-time address.

## How often Underpass checks

| Stage                      | Checked every |
| -------------------------- | ------------- |
| Deposit pending            | 15 seconds    |
| ASP review                 | 1 minute      |
| Anonymity wait             | 5 minutes     |
| Waiting for ZEC            | 30 seconds    |
| Relayed withdrawal landing | 15 seconds    |

Checks only run while an Underpass tab is open.
