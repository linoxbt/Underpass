# Timings

<p class="lead">How long each stage takes, what sets the time, and whether anything can change it.</p>

## Keep in Zcash

| Stage                         | Typical                                                    | Upper bound               | Set by                                      |
| ----------------------------- | ---------------------------------------------------------- | ------------------------- | ------------------------------------------- |
| Depositing into the pool      | Under a minute                                             | Wallet and gas            | BNB Chain                                   |
| Waiting for ASP review        | Under an hour                                              | 7 days                    | 0xbow's ASP                                 |
| Waiting for more deposits     | 1 day at least; 3 to 6 days at December 2026 pool activity | Depends on the pool       | Underpass's wait: 24 h and 5 later deposits |
| Getting a swap quote          | Seconds                                                    | —                         | 1Click                                      |
| Relayer withdrawing           | 1 to 2 minutes                                             | 10 minutes before a retry | 0xbow's relayer                             |
| Swapping through NEAR Intents | 3 to 8 minutes                                             | Until refund              | 1Click and Zcash confirmations              |
| Optional delay (off)          | 2 to 12 hours                                              | 12 hours                  | Underpass                                   |

ASP review and the anonymity wait run at the same time. The wait's 24 hours count from the deposit, so a one-hour review is hidden inside it.

## Bring back

| Stage                         | Typical                               | Set by               |
| ----------------------------- | ------------------------------------- | -------------------- |
| Waiting for your ZEC          | A few minutes                         | NoirWallet and Zcash |
| Swapping through NEAR Intents | 5 to 10 minutes                       | 1Click               |
| Depositing into the pool      | Under a minute                        | BNB Chain            |
| Waiting for ASP review        | Under an hour                         | 0xbow's ASP          |
| In the pool                   | Until you exit                        | You                  |
| Withdraw                      | 1 to 2 minutes, once the wait is over | 0xbow's relayer      |

A Bring back quote on Dec 18, 2026 estimated about 7.6 minutes from payment to BNB on the one-time address.

## How often Underpass checks

| Stage                      | Checked every |
| -------------------------- | ------------- |
| Deposit pending            | 15 seconds    |
| ASP review                 | 1 minute      |
| Anonymity wait             | 5 minutes     |
| Waiting for your ZEC       | 30 seconds    |
| Relayed withdrawal landing | 15 seconds    |

Checks only run while an Underpass tab is open.
