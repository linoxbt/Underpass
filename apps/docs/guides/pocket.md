# Keep ZEC in a Pocket

<p class="lead">A Pocket is shielded ZEC kept on NEAR's private shard, as a balance only your device can spend. Spend it a part at a time, whenever you choose: into the Privacy Pool on BNB Chain, to someone on BNB Chain, or back to Zcash.</p>

## Who it is for

The freelancer paid in ZEC who doesn't yet know where the money goes. Fill a Pocket once from NoirWallet. Next week, put some of it into the pool, pay a contractor in USDT, and send the rest back to your shielded address. No public chain shows the balance, or which spend came from it.

## Fill it

<ol class="steps">
<li>On the Bridge page, switch to <strong>From Zcash</strong> and choose the <strong>Pocket</strong> chip.</li>
<li>Enter how much ZEC to keep, at least 0.002. The card shows it landing on NEAR's private shard.</li>
<li>Connect NoirWallet, or paste a shielded <code>u1…</code> address. What you don't spend goes back there.</li>
<li>Connect your BNB wallet and unlock. It signs free messages and sends nothing.</li>
<li>Choose <strong>Fill Pocket</strong>, then <strong>Send ZEC</strong> and approve once in NoirWallet.</li>
</ol>

The ZEC lands in a private account on NEAR's private shard, owned by a one-time key in your browser's vault. The transfer then shows the Pocket: its balance, read from the account itself, and how long it has been held.

## Spend it

Choose one, enter an amount and choose **Spend**. One spend runs at a time.

| Spend         | What happens                                                                                                                                                                                                                        |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Into the pool | Underpass makes a [pay link](/guides/pay-link) of yours and pays it from the Pocket. The BNB lands on that link's one-time address and becomes a new Privacy Pools note of yours, ready for a [private exit](/guides/private-exit). |
| To a person   | 1Click pays an exact amount of BNB or USDT to their BNB Chain address. The payment comes from a 1Click solver, not from you.                                                                                                        |
| To Zcash      | The ZEC you enter goes to a shielded address, yours or someone else's. 1Click's fee comes out of it, so slightly less arrives.                                                                                                      |

Each spend is one intent signed by the Pocket's key and sent to 1Click, for no more than that spend costs. A spend the Pocket can't cover is refused before anything is signed. A refunded spend goes back into the Pocket and is quoted again.

**Cancel** next to a spend drops it while nothing has been signed for it, for example when it waits for the rate. A spend into the pool cancels its pay link too.

**Empty to Zcash** cancels any spend still waiting, sends everything left back to the shielded address the Pocket was filled from, and ends it. If 1Click refunds that return, it is tried again, up to three times. A leftover too small to send back stays in the private account; its key, under **One-time key** on the transfer, recovers it.

## What it hides, and what it doesn't

- **Hidden on every public chain:** the balance, how long it is held, and which spends came from it.
- **Hidden on Zcash:** your address and balance. You fill it from the shielded pool.
- **Seen by 1Click:** which deposit filled the account and which spends left it, as with any swap through it.
- **Public on BNB Chain:** each payout, from a solver. A spend into the pool then shows a deposit from a one-time address.

## Keep in mind

- Spends run while Underpass is open on the device that holds the key. Close the tab and the Pocket waits.
- The key lives only in this device's vault. Back it up: see [Backups and recovery](/guides/recovery).
- A spend into the pool needs at least the pool minimum, 0.02 BNB.
