# Pay people from shielded ZEC

<p class="lead">Pay up to 20 people on BNB Chain from shielded ZEC with one approval in NoirWallet. Each gets an exact amount in BNB or USDT, paid from NEAR's private shard. No payment names your wallet, or anyone else you paid.</p>

## Who it is for

Someone who holds shielded ZEC and owes people on BNB Chain: a team paid in USDT, a few contractors, a split bill. They get stablecoins or BNB at their own address. The payment they see comes from a 1Click solver, not from you.

## Pay

<ol class="steps">
<li>Open <strong>Spend</strong> from the menu.</li>
<li>Choose <strong>USDT</strong> or <strong>BNB</strong>, and add up to 20 addresses with the exact amount each gets. You can paste a whole list, one <code>address, amount</code> per line, or a freelancer's <a href="#pay-invoices">pay link</a> in place of an address.</li>
<li>Keep <strong>Spread out</strong>, or choose <strong>All at once</strong> if speed matters more than privacy.</li>
<li>Connect NoirWallet, or paste a shielded <code>u1…</code> refund address to pay from another wallet.</li>
<li>Connect your BNB wallet and unlock. It signs free messages and sends nothing.</li>
<li>Choose <strong>Pay</strong>, then <strong>Send ZEC</strong> on the transfer and approve once in NoirWallet.</li>
</ol>

## Pay invoices

A freelancer who uses Underpass sends you a [pay link](/guides/pay-link) as their invoice. Paste it where an address goes: the row fills in with their one-time address and the exact BNB the link asks for, and locks. Paste up to 20, from different freelancers, and pay them all with one approval.

Each invoice is paid like a person, then each freelancer's own Underpass puts the BNB into the Privacy Pool as their note. Their money never sits at a wallet anyone can name. Nothing on BNB Chain connects your payment to them, or one freelancer to another.

- Invoices are paid in BNB. With an invoice in the list, USDT is off.
- An invoice that is already paid is refused before you pay anything.
- If someone else pays an invoice before its turn, Underpass skips it. Its share comes back to your shielded address with the leftover.

## What happens

| #   | Stage                                | What is happening                                                                                                     | Typical time                                                        |
| --- | ------------------------------------ | --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| 1   | Waiting for your ZEC                 | 1Click waits for your one shielded payment.                                                                           | A few minutes                                                       |
| 2   | Swapping through NEAR Intents        | The ZEC lands in a private account on NEAR's private shard, owned by a one-time key in your browser.                  | A few minutes                                                       |
| 3   | Paying people from the private shard | For each person, 1Click quotes the exact amount (`EXACT_OUTPUT`) and the one-time key signs one intent that funds it. | Spread out: 5 to 30 minutes each. All at once: a minute or two each |
| 4   | Paid                                 | Everyone is paid. Leftover ZEC goes back to your shielded address.                                                    | —                                                                   |

You pay what the payouts cost when you start, plus a margin for the rate to move: 5% when payments are spread out, 3% when they go all at once. What isn't used comes back to you. If the rate moves further, Underpass waits rather than sign a payment the account can't cover. A refunded payment goes back into the private account and is tried again.

The payments run while Underpass is open on your device. If you close it, they carry on when you open it again. A Pocket spend goes when you press Spend, with no wait: its timing is yours.

## Spread out or all at once

Payments that land one after another look like one payroll, even though none of them names you. **Spread out**, the default, waits a random 5 to 30 minutes before each person. That makes a list harder to tie together; it can't make it impossible, and a short list to people who know each other can still be guessed.

**Pay the rest now** on the transfer drops the remaining waits.

## What it hides, and what it doesn't

- **Hidden from each person:** your wallet, your ZEC, and the others. Each payment comes from a 1Click solver, out of NEAR's private shard.
- **Hidden on Zcash:** your balance and address. You pay from the shielded pool.
- **Seen by 1Click:** which deposit funded which payments, as with any swap through it.
- **Public on BNB Chain:** each person received an amount from a solver, and when. Nothing on BNB Chain names you.
- **Still possible to guess:** that payments close together in time and size came from one payer. The Dec 23 test payouts went out 4 minutes apart, before the waits existed. See [Find who paid](https://underpass.linoxbt.tech/replay), where you can try it on that payment.
