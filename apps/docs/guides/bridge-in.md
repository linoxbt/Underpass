# Bridge shielded ZEC to BNB

<p class="lead">Pay shielded ZEC from NoirWallet or any Zcash wallet and receive a private BNB note in the pool. Exit it to any BNB address when you choose, or name the address up front and it is delivered on its own.</p>

## Prerequisites

- **A Zcash wallet** with shielded ZEC: NoirWallet, or any wallet that opens ZIP-321 payment requests (Zashi, YWallet, Zingo and others).
- **A BNB Chain wallet** to unlock Underpass. It signs two free messages and sends nothing. The BNB you start a transfer never touches it.
- Enough ZEC for at least **0.02 BNB**, the pool minimum, plus the swap's costs.

## Start the transfer

<ol class="steps">
<li>On the Keep page, choose <em>Bring it back</em> under the card, so it reads <em>From Zcash, To BNB Chain</em>.</li>
<li>Connect NoirWallet and your BNB wallet, then unlock.</li>
<li>Enter the BNB amount you want in the pool, at least 0.02. The ZEC panel shows what you'll pay.</li>
<li>Choose <strong>Bring back to BNB Chain</strong>. Underpass locks a 1Click quote to a fresh one-time BNB address.</li>
<li>On the transfer, choose <strong>Send ZEC</strong> and approve the payment in NoirWallet. It is paid from your shielded balance.</li>
</ol>

## The stages

| #   | Stage                         | What is happening                                                         | Typical time          |
| --- | ----------------------------- | ------------------------------------------------------------------------- | --------------------- |
| 1   | Waiting for your ZEC          | Underpass waits for 1Click to see your payment.                           | A few minutes         |
| 2   | Swapping through NEAR Intents | 1Click swaps the ZEC and sends BNB to the one-time address.               | 5 to 10 minutes       |
| 3   | BNB received                  | The BNB is on the one-time address.                                       | —                     |
| 4   | Depositing into the pool      | The one-time address deposits into the pool from a one-time pool account. | Under a minute        |
| 5   | Waiting for ASP review        | The ASP reviews the deposit.                                              | Usually under an hour |
| 6   | In the pool                   | Your note is ready. Use Withdraw when the wait ends.                      | —                     |

## Pay from any Zcash wallet

Without NoirWallet, paste a shielded `u1…` address in **Any Zcash wallet · u1… refund address**. Refunds go there. On the transfer, Underpass shows a payment QR code with the 1Click deposit address and the exact amount:

- Scan it, or tap it on a phone, to open your wallet with both filled in.
- Or copy the amount and the address.
- Pay from your shielded balance, the exact amount, before the quote's deadline.

Underpass notices the payment at 1Click on its own. With NoirWallet connected, **Pay from another Zcash wallet** shows the same code.

## Deliver to an address

Fill **Deliver to · 0x…** and the note goes there privately on its own once the [anonymity wait](/privacy/anonymity-wait) ends, through the relayer like a [Withdraw](/guides/private-exit). Set **Privacy** to **Fast** to deliver as soon as the ASP approves instead, with a smaller crowd. Pick **USDT** next to the address to have it arrive as USDT instead, swapped in the same exit; see [Receive USDT instead of BNB](/guides/private-exit#receive-usdt-instead-of-bnb).

Use a fresh address. Underpass refuses addresses that would link the exit to the deposit, and warns if you name the wallet you unlocked with. The delivery runs while Underpass is open in a tab; [notifications](/guides/notifications) tell you when it is ready.

## Delay

**Hold 2–12 h first** on the Bring back card holds your ZEC on NEAR's private shard for a random time before it becomes BNB. Your ZEC payment then no longer pairs with the BNB arrival by time or amount. See [The optional delay](/privacy/timing-and-amounts#the-optional-delay).

## Refund address

If 1Click can't complete the swap, it refunds your ZEC. Underpass gives 1Click your shielded address, with any transparent receiver removed, as the refund address. If 1Click won't accept a shielded refund address, Underpass asks before falling back to NoirWallet's transparent address, because a transparent refund would be public.

## Paying only once

Underpass saves the payment request before NoirWallet opens. If the page reloads mid-payment, it checks 1Click for your ZEC instead of asking you to pay again. While it looks, the button reads **Looking for your ZEC at 1Click…** for up to 20 minutes. A payment made from another wallet is picked up the same way.

A quote that is more than an hour past its deadline with nothing paid is retired. If ZEC still arrives after that, 1Click refunds it.

## Next: exit the pool

The transfer ends with a note in the pool, not BNB in a wallet. That is deliberate: withdrawing straight away would pair the withdrawal with your deposit by timing. When you want the BNB, see [Withdraw](/guides/private-exit).
