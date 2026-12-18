# How Underpass works

<p class="lead">A bridge in either direction passes through the Privacy Pools pool on BNB Chain. The pool is what separates the wallet that went in from the wallet that comes out.</p>

## The three pieces

**Privacy Pools v2** is a pool contract on BNB Chain run by 0xbow. Anyone can deposit BNB. A withdrawal proves, with a zero-knowledge proof, that it spends _some_ approved deposit, without saying which one. An Association Set Provider (ASP) reviews each deposit first and admits only approved ones. A deposit the ASP declines can always leave the pool by _ragequit_, back to the wallet that made it.

**NEAR Intents 1Click** quotes and performs the swap between BNB and ZEC. Underpass asks for `confidentiality: "advanced"`, so the swap runs as confidential intents and is not published on NEAR.

**Zcash's shielded pool** is where ZEC lands on the way out and where it comes from on the way in. Shielded Zcash transactions hide amounts, senders and receivers.

## Bridge out: BNB → shielded ZEC

<ol class="steps">
<li><strong>Deposit.</strong> Your BNB wallet deposits into the Privacy Pools pool. This transaction is public: anyone can see your wallet deposited.</li>
<li><strong>ASP review.</strong> 0xbow's ASP reviews the deposit. Approval is usually within an hour and can take up to 7 days. See <a href="/docs/privacy/asp-review">ASP review</a>.</li>
<li><strong>Anonymity gate.</strong> Underpass holds your note in the pool until at least 24 hours have passed <em>and</em> 5 other BNB deposits have arrived after yours, so your deposit has company. See <a href="/docs/privacy/anonymity-gate">the anonymity gate</a>.</li>
<li><strong>Relayed withdrawal.</strong> Your browser makes a fresh one-time BNB address. 0xbow's relayer withdraws your note to it, paying the gas. Your wallet signs nothing here, so nothing on-chain ties the withdrawal to you.</li>
<li><strong>Swap.</strong> 1Click quotes BNB → ZEC for the amount that arrived, and the one-time key sends the BNB to 1Click's deposit address.</li>
<li><strong>Payout.</strong> 1Click pays ZEC straight to your shielded Zcash address. Underpass removes any transparent receiver from your address first, so the ZEC can only land shielded.</li>
</ol>

## Bridge in: shielded ZEC → BNB

<ol class="steps">
<li><strong>Quote.</strong> 1Click quotes ZEC for exactly the BNB to deposit, plus a little gas, paid to a fresh one-time BNB address.</li>
<li><strong>Pay.</strong> NoirWallet pays the quote from its shielded balance.</li>
<li><strong>Swap.</strong> 1Click swaps the ZEC and sends BNB to the one-time address. This usually takes 5 to 10 minutes.</li>
<li><strong>Deposit.</strong> The one-time address deposits the BNB into the pool from a one-time pool account. Your own BNB wallet never appears.</li>
<li><strong>ASP review.</strong> The ASP reviews the deposit, as above.</li>
<li><strong>Private exit, when you want.</strong> Once the note is approved and the anonymity gate is open, <a href="/docs/guides/private-exit">Private exit</a> has the relayer withdraw it to any address you choose.</li>
</ol>

## Where your funds are at each moment

| Stage                   | Funds are                                          | Who can move them                                      |
| ----------------------- | -------------------------------------------------- | ------------------------------------------------------ |
| Before you start        | In your wallet                                     | You                                                    |
| In the pool             | In the Privacy Pools contract, as a note           | Only a proof made from your browser's keys             |
| Relayer withdrawing     | Moving from the pool to a one-time address         | The pool contract, as the proof says                   |
| On the one-time address | At an address whose key is in your browser's vault | Your browser                                           |
| Swapping                | With 1Click, under a signed quote                  | 1Click, which pays out or refunds the one-time address |
| Delivered               | At your shielded Zcash address                     | You                                                    |

## Optional: a delay on NEAR's private shard

Underpass can hold the swapped ZEC in a confidential account on NEAR for a random 2 to 12 hours before paying it out, so the payout is not right after the swap. This is built but switched off on the live app until it has been tested with funds. See [Timing and amounts](/privacy/timing-and-amounts#the-optional-delay).

## Everything resumes

Each transfer is a small state machine saved in an encrypted store in your browser. If you close the tab or your computer sleeps, the transfer picks up where it stopped the next time you open Underpass. It only moves forward while a tab is open. During a long wait, [ready notifications](/guides/notifications) tell you when to come back.
