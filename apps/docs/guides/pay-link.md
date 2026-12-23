# Get paid in ZEC by link

<p class="lead">Make a link for an amount of BNB and send it to whoever pays you. They pay in shielded ZEC with one approval in NoirWallet, or from any Zcash wallet. The money lands in your Privacy Pools account on BNB Chain, not in a wallet anyone can see.</p>

## Who it is for

A freelancer whose client holds ZEC. The client pays from their shielded balance. You receive a private BNB note you can exit to any address later, so the client never learns your wallet and the chain never links their payment to it.

## Make a link

<ol class="steps">
<li>On the Bridge page, choose the arrow button so it reads <em>From Zcash, To BNB Chain</em>.</li>
<li>Open <strong>Advanced</strong> and turn on <strong>Invoice</strong>.</li>
<li>Connect your BNB wallet and unlock. It signs free messages and sends nothing.</li>
<li>Enter the BNB you want to receive, at least 0.02. Optionally name a BNB address it delivers itself to once the anonymity wait ends.</li>
<li>Choose <strong>Make pay link</strong>, then <strong>Copy pay link</strong> or show the QR code.</li>
</ol>

The link names a fresh one-time BNB address and the amount. It holds no wallet of yours, no name and no Zcash address. It travels after the `#` in the URL, which browsers never send to a server.

Keep the device you made it on: it holds the one-time key that moves the payment into the pool. A [vault backup](./recovery) covers it.

## What the payer does

<ol class="steps">
<li>Open the link. No Underpass account and no BNB wallet are needed.</li>
<li>Connect NoirWallet, or paste a shielded <code>u1…</code> address for refunds to pay from another wallet.</li>
<li>Choose <strong>Get a quote</strong>. 1Click quotes the ZEC for exactly the link's BNB, with confidentiality <code>advanced</code>.</li>
<li>Choose <strong>Pay with NoirWallet</strong> and approve once. Or scan the payment QR code from another wallet.</li>
</ol>

If the swap fails, 1Click refunds the payer's ZEC to the payer's own address. A link can be paid once: the page refuses a link whose address has already received BNB.

## The stages, on your side

| #   | Stage                    | What is happening                                                         | Typical time                 |
| --- | ------------------------ | ------------------------------------------------------------------------- | ---------------------------- |
| 1   | Waiting for payment      | Underpass watches the one-time address for the payer's BNB.               | Until they pay               |
| 2   | BNB received             | 1Click delivered the BNB.                                                 | 5 to 10 minutes after paying |
| 3   | Depositing into the pool | The one-time address deposits into the pool from a one-time pool account. | Under a minute               |
| 4   | Waiting for ASP review   | The ASP reviews the deposit.                                              | Often hours                  |
| 5   | In the pool              | Your note is ready. Use Withdraw when the wait ends.                      | —                            |

The deposit runs while Underpass is open on your device. If the payer pays while it is closed, the BNB waits on the one-time address until you open it.

## What it hides, and what it doesn't

- **Hidden:** your wallet. The payment lands on a one-time address that deposits into the pool, and your exit leaves through the relayer to an address only you choose.
- **Hidden:** the payer's ZEC balance and address, which stay in Zcash's shielded pool.
- **Seen by 1Click:** which deposit address paid which one-time address, as with any bridge in.
- **Seen by the payer:** the one-time address and its pool deposit, both public on BNB Chain. Not where the note goes after.
