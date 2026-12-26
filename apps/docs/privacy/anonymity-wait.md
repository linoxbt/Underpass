# The anonymity wait

<p class="lead">Underpass withdraws your note only once it has company: as many later deposits as you choose, one at least. This is what usually decides how long a transfer takes.</p>

## Why it exists

If you deposit and withdraw a few minutes later, and nobody else deposited in between, anyone can pair the two by timing, however good the zero-knowledge proof is. The pool hides you among the deposits that could have funded the withdrawal. The wait makes sure there are some.

## The rule

You choose how many later deposits to wait for, from **1 to 10**. A note can leave when **both** are true:

| You pick        | Later BNB deposits | Age since your deposit |
| --------------- | ------------------ | ---------------------- |
| **1** (starts)  | At least 1         | At least 6 hours       |
| **2**           | At least 2         | At least 12 hours      |
| **3**           | At least 3         | At least 18 hours      |
| **4** to **10** | As many as picked  | At least 24 hours      |

You can change the number while the transfer waits, on its own page. **Fast** skips the wait.

Both count from your deposit's time on-chain. They are read from the ASP's public event snapshot, which lists every deposit into the pool. A transfer started before December 26, 2026 keeps its rule, 5 deposits and 24 hours, until you change it.

## Estimating when yours opens

The hours are fixed. The deposits depend on other people, and only deposits at least as large as yours count, so larger amounts wait longer. At the pool's rate in late December 2026:

| You keep | Waiting for 1 | Waiting for 5 | Open deposits of the same size |
| -------- | ------------- | ------------- | ------------------------------ |
| 0.02 BNB | About a day   | 4 to 6 days   | 40                             |
| 0.05 BNB | About 3 days  | About 15 days | 3                              |
| 0.1 BNB  | About 5 days  | About 25 days | 5                              |

Keep shows the estimate, live, for the amount and the number you pick.

To work it out yourself:

1. Take the pool's recent rate of BNB deposits per day, counting only those at least as large as yours. The **Pool** section of Trace shows the overall rate under **Last 30 days**.
2. Divide the number you picked by that rate.
3. Take whichever is longer: that result, or the hours in the table above.

::: info Example
Waiting for 5, a deposit at 15:59 UTC on Dec 18 passes the 24-hour mark at 15:59 UTC on Dec 19. At about one BNB deposit a day, the fifth later deposit arrives around Dec 22 or 23, and that is when the wait ends.
:::

## While it waits

The transfer shows _Waiting_, with a status such as _2 of 5 later deposits, 19 h left of the 24 h wait, opens in ~3 days_. The estimate comes from the pool's deposit rate over the last 30 days, the same one the Trace and Withdraw pages show. Deposits from your own other transfers in this vault aren't counted: they hide you from no one. Nor are deposits smaller than yours: none of them could have paid your withdrawal. Underpass checks every 5 minutes while a tab is open.

## A random wait at the end

Anyone can work out the moment a deposit's wait ends: the pool's deposit times are public. A withdrawal that went at that moment would pair itself with its deposit. So each transfer draws a random wait of **1 to 12 hours**, or **1 to 6 hours** when you wait for one deposit, when it starts, from your browser's cryptographic random source, and goes that long after its wait ends. The transfer shows _Wait over. Leaves at a random time, in about 4 h_. Ready notifications wait for the same moment. **Fast** skips both waits.

## Round amounts

The withdrawal is your deposit less the relayer's fee, so a distinctive amount would pair the two however long you wait. A Keep in Zcash transfer takes round amounts only: steps of 0.01 BNB, or whole dollars of USDT. **Max** rounds down to one.

## Leaving early

| Transfer        | Early exit?                                                                                                                         |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Keep in Zcash   | Yes, with **Privacy: Fast** on the Keep card or **Go fast** on a waiting transfer. The payout then waits only for the ASP's review. |
| Bring back note | Yes, with **Withdraw early** on the Withdraw page. The [privacy receipt](/privacy/receipt) records how small the crowd was.         |

## What a lower number gives up

The number is a privacy setting, not a technical limit. A lower one finishes sooner and makes your transfer easier to trace. Replayed over the 30 days to December 26, 2026, a 0.02 BNB deposit would have left after about 20 hours waiting for 1, and 5.7 days waiting for 5.

Waiting for 1, often a single person has deposited between your deposit and its withdrawal. A watcher who bets on recent deposits then has about two to choose from, not six. Every earlier deposit of your size is still a possible source, but a less likely one. Pick a higher number when that matters to you.
