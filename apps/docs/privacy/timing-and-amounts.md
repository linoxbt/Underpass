# Timing and amounts

<p class="lead">Zero-knowledge proofs hide which deposit a withdrawal spends. Timing and amounts can still give it away. Here is how Underpass limits that, and what you can do.</p>

## Amounts

Amounts on BNB Chain are public. A deposit of 0.0731 BNB followed later by a withdrawal of about 0.0731 BNB is easy to pair, even in a large pool.

- Prefer **common amounts** such as 0.02, 0.05 or 0.1 BNB.
- Underpass warns you on the Keep page when an amount looks distinctive.
- Whole-note withdrawals leave only a tiny remainder (dust) in the pool.
- **Split the payout** to break the amount link entirely: the note leaves in 2 to 5 parts of random size, at random times, so no withdrawal equals your deposit. See [Split the payout](/guides/keep#split-the-payout).

## Timing

Underpass separates your deposit and withdrawal with the [anonymity wait](/privacy/anonymity-wait): 1 later deposit and 6 hours on Standard, 5 and 24 hours on Full.

After the wait, the relayer's withdrawal, the one-time address's payment to 1Click and 1Click's Zcash payout happen within minutes. That chain of events is public on BNB Chain, but none of it names your wallet. The link to your wallet is broken in the pool.

## The optional delay

Underpass can add a random 2 to 12 hour delay by holding the ZEC in a confidential account on NEAR's private shard. The account belongs to the transfer's one-time key.

**Keep in Zcash:**

1. The swap pays ZEC into the confidential account.
2. After a random wait between 2 and 12 hours, 1Click quotes a payout from that account to your shielded address.
3. The browser checks the payout moves at most the held ZEC, only to that quote, then the one-time key signs it.

**Split release.** A large hold pays out in 2 or 3 parts instead of one. Each part has a random size and its own random time in the 2–12 hour window, at least 20 minutes apart. No part equals the deposit, and no two parts are the same size, so a watcher can't pair one payout with one swap by amount. Parts are used only when each one is worth at least 50 times the ZEC withdrawal fee: 2 parts from about 0.13 ZEC held, 3 from about 0.23 ZEC. A smaller hold pays out in one go. The transfer page shows **Paid in parts** and the proof lists each part's payout and Zcash transaction.

**Bring back:**

1. Your ZEC goes into the confidential account instead of being swapped at once. Underpass asks for 2% more ZEC than today's swap needs, so a move in the rate during the wait is covered.
2. After a random wait between 2 and 12 hours, all the held ZEC is swapped to BNB on the one-time address, with one intent the one-time key signs. If the rate would give more than 3% less BNB than agreed, it waits up to a day for the rate to recover, then accepts up to 15% less, and never lower.
3. The pool deposit takes whatever BNB arrived, rounded down to 0.001 BNB.

Without the delay, the ZEC payment and the BNB arrival pair by amount and time. With it, the BNB arrival pairs with any swap in the 2–12 hour window, and its amount follows the rate, not your payment.

Turn it on with the **Hold 2–12 h first** button on the Bring back card.

## What you can do

- Use common amounts.
- Split the payout into parts, to one or several shielded addresses.
- Use a fresh BNB address for a Withdraw.
- Don't move the ZEC right after a Keep in Zcash transfer in a way that reveals the amount.
- Wait longer than that if you can; it only helps.
