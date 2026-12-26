# The anonymity wait

<p class="lead">Underpass withdraws your note only once it has company: at least one other deposit after yours on Standard, five on Full. This is what usually decides how long a transfer takes.</p>

## Why it exists

If you deposit and withdraw a few minutes later, and nobody else deposited in between, anyone can pair the two by timing, however good the zero-knowledge proof is. The pool hides you among the deposits that could have funded the withdrawal. The wait makes sure there are some.

## The rule

A note can leave when **both** are true:

| Condition              | Standard         | Full              |
| ---------------------- | ---------------- | ----------------- |
| Later BNB deposits     | At least 1       | At least 5        |
| Age since your deposit | At least 6 hours | At least 24 hours |

Keep starts on Standard. A Bring back note's **Withdraw** follows Full. **Fast** skips the wait.

Both count from your deposit's time on-chain. They are read from the ASP's public event snapshot, which lists every deposit into the pool.

## Estimating when yours opens

The hours are fixed. The deposits depend on other people, and only deposits at least as large as yours count, so larger amounts wait longer. At the pool's rate in late December 2026:

| You keep | Standard     | Full          | Open deposits of the same size |
| -------- | ------------ | ------------- | ------------------------------ |
| 0.02 BNB | About a day  | 4 to 6 days   | 40                             |
| 0.05 BNB | About 3 days | About 15 days | 3                              |
| 0.1 BNB  | About 5 days | About 25 days | 5                              |

Keep shows both numbers, live, for the amount you type.

For 0.02 BNB, you can also look at the **Pool** section of the Trace page in the app. Its **Wait** figure is this estimate on Standard for a deposit made now, worked out from the last 30 days' rate (shown under **Last 30 days**, for example _0.90 a day_).

To work it out yourself:

1. Take the pool's recent rate of BNB deposits per day, counting only those at least as large as yours.
2. Divide 1 (Standard) or 5 (Full) by that rate.
3. Take whichever is longer: that result, or 6 hours (Standard) or 24 hours (Full).

In mid-December 2026, the BNB pool was getting roughly one to two deposits a day. That puts a 0.02 BNB transfer at about **a day** on Standard and **3 to 7 days** on Full. A busy week is faster.

::: info Example
On Full, a deposit at 15:59 UTC on Dec 18 passes the 24-hour mark at 15:59 UTC on Dec 19. At about one BNB deposit a day, the fifth later deposit arrives around Dec 22 or 23, and that is when the wait ends.
:::

## While it waits

The transfer shows _Waiting_, with a status such as _2 of 5 later deposits, 19 h left of the 24 h wait, opens in ~3 days_. The estimate comes from the pool's deposit rate over the last 30 days, the same one the Trace and Withdraw pages show. Deposits from your own other transfers in this vault aren't counted: they hide you from no one. Nor are deposits smaller than yours: none of them could have paid your withdrawal. Underpass checks every 5 minutes while a tab is open.

## A random wait at the end

Anyone can work out the moment a deposit's wait ends: the pool's deposit times are public. A withdrawal that went at that moment would pair itself with its deposit. So each transfer draws a random wait of **1 to 12 hours** on Full, or **1 to 6 hours** on Standard, when it starts, from your browser's cryptographic random source, and goes that long after its wait ends. The transfer shows _Wait over. Leaves at a random time, in about 4 h_. Ready notifications wait for the same moment. **Fast** skips both waits.

## Round amounts

The withdrawal is your deposit less the relayer's fee, so a distinctive amount would pair the two however long you wait. A Keep in Zcash transfer takes round amounts only: steps of 0.01 BNB, or whole dollars of USDT. **Max** rounds down to one.

## Leaving early

| Transfer        | Early exit?                                                                                                                         |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Keep in Zcash   | Yes, with **Privacy: Fast** on the Keep card or **Go fast** on a waiting transfer. The payout then waits only for the ASP's review. |
| Bring back note | Yes, with **Withdraw early** on the Withdraw page. The [privacy receipt](/privacy/receipt) records how small the crowd was.         |

## What Standard gives up

The thresholds are a privacy setting, not a technical limit. Lower numbers finish sooner and make your transfer easier to trace. Replayed over the 30 days to December 26, 2026, a 0.02 BNB deposit would have left after about 20 hours on Standard and 5.7 days on Full.

On Standard, often a single person has deposited between your deposit and its withdrawal. A watcher who bets on recent deposits then has about two to choose from, not six. Every earlier deposit of your size is still a possible source, but a less likely one. Choose **Full** when that matters to you.
