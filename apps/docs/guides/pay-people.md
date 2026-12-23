# Pay people from shielded ZEC

<p class="lead">Pay up to five people on BNB Chain from your shielded ZEC with one approval in NoirWallet. Each gets an exact amount in BNB or USDT, paid from NEAR's private shard. No one sees your wallet, or who else you paid.</p>

## Who it is for

Someone who holds shielded ZEC and owes people on BNB Chain: a team paid in USDT, a few contractors, a split bill. They get stablecoins or BNB at their own address. The payment they see comes from a 1Click solver, not from you.

## Pay

<ol class="steps">
<li>Open <strong>Pay people</strong> from the menu, or the <strong>Pay people</strong> chip on the Bridge page when it reads <em>From Zcash</em>.</li>
<li>Choose <strong>USDT</strong> or <strong>BNB</strong>, and add up to five addresses with the exact amount each gets.</li>
<li>Connect NoirWallet, or paste a shielded <code>u1…</code> refund address to pay from another wallet.</li>
<li>Connect your BNB wallet and unlock. It signs free messages and sends nothing.</li>
<li>Choose <strong>Pay</strong>, then <strong>Send ZEC</strong> on the transfer and approve once in NoirWallet.</li>
</ol>

## What happens

| #   | Stage                                | What is happening                                                                                                     | Typical time         |
| --- | ------------------------------------ | --------------------------------------------------------------------------------------------------------------------- | -------------------- |
| 1   | Waiting for your ZEC                 | 1Click waits for your one shielded payment.                                                                           | A few minutes        |
| 2   | Swapping through NEAR Intents        | The ZEC lands in a private account on NEAR's private shard, owned by a one-time key in your browser.                  | A few minutes        |
| 3   | Paying people from the private shard | For each person, 1Click quotes the exact amount (`EXACT_OUTPUT`) and the one-time key signs one intent that funds it. | A minute or two each |
| 4   | Paid                                 | Everyone is paid. Leftover ZEC goes back to your shielded address.                                                    | —                    |

You pay what the payouts cost when you start, plus 3% for the rate to move. If the rate moves further, Underpass waits rather than sign a payment the account can't cover. A refunded payment goes back into the private account and is tried again.

The payments run while Underpass is open on your device.

## What it hides, and what it doesn't

- **Hidden from each person:** your wallet, your ZEC, and the others. Each payment comes from a 1Click solver, out of NEAR's private shard.
- **Hidden on Zcash:** your balance and address. You pay from the shielded pool.
- **Seen by 1Click:** which deposit funded which payments, as with any swap through it.
- **Public on BNB Chain:** each person received an amount from a solver. Nothing on BNB Chain names you.
