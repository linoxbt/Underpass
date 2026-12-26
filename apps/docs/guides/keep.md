# Bridge BNB or USDT to shielded ZEC

<p class="lead">Send BNB or USDT from your wallet and receive ZEC at a shielded Zcash address, with no on-chain link between the two.</p>

::: info Time to complete
A few minutes of your time, then usually **about a day** of waiting while the pool gathers other deposits around yours. The wait is what makes the transfer private. See [The anonymity wait](/privacy/anonymity-wait).
:::

## Prerequisites

- A regular BNB Chain wallet with at least 0.02 BNB, or 11 USDT, plus about 0.0005 BNB for gas.
- A shielded Zcash unified address (`u1…`). NoirWallet fills it in when connected.
- A [backup of your vault](/guides/recovery#back-up-your-vault) is strongly recommended.

## Start the transfer

<ol class="steps">
<li><strong>Open the Keep page</strong> and make sure it reads <em>From BNB Chain, To Zcash</em>. To go the other way, use <em>Bring it back</em> under the card.</li>
<li><strong>Connect and unlock.</strong> The main button walks you through whatever is missing: connect your BNB wallet, switch to BNB Chain, then unlock with two free signatures.</li>
<li><strong>Enter an amount</strong> of at least 0.02 BNB, in steps of 0.01 BNB (whole dollars for USDT): an odd amount would pair your deposit with its withdrawal. <em>Max</em> fills in your balance minus the gas reserve, rounded down. The ZEC panel shows the estimated payout.</li>
<li><strong>Set the recipient.</strong> With NoirWallet connected, its shielded address is used. Otherwise paste a <code>u1…</code> address. Transparent <code>t1…</code> addresses are refused.</li>
<li><strong>Review the details</strong> under the panels: relayer fee, release rule, <em>Ready in</em> (the likely wait at the pool's recent deposit rate) and estimated swap time.</li>
<li><strong>Choose Keep</strong> and confirm in your wallet. Underpass first proves the deposit in your browser, which takes a few seconds, then asks your wallet to send it.</li>
</ol>

Once the deposit is sent, the card switches to your transfer's stages. The [Activity panel](/guides/tracking) beside it lists all your transfers.

## The stages

| #   | Stage                | What is happening                                                             | Typical time                        |
| --- | -------------------- | ----------------------------------------------------------------------------- | ----------------------------------- |
| 1   | Depositing           | Your deposit is being mined and recorded in your pool account.                | Under a minute                      |
| 2   | Checking             | 0xbow's ASP is reviewing the deposit.                                         | Usually under an hour, up to 7 days |
| 3   | Waiting              | Underpass waits for 6 hours and 1 later BNB deposit (5 and 24 hours on Full). | About a day; 3 to 7 days on Full    |
| 4   | Getting a swap quote | A one-time address is made and 1Click quotes BNB → ZEC.                       | Seconds                             |
| 5   | Withdrawing          | The relayer withdraws your note to the one-time address.                      | 1 to 2 minutes                      |
| 6   | Swapping             | The one-time address pays 1Click, which swaps and pays your shielded address. | 3 to 8 minutes                      |
| 7   | Delivered            | ZEC is at your shielded address.                                              | —                                   |

Stages 2 and 3 overlap: the hours and the deposits count from your deposit, not from approval.

## While you wait

- **Close the tab if you like.** Progress is saved in your browser's vault, and the transfer picks up where it stopped when you open Underpass again. It only moves while a tab is open, so turn on notifications to hear when to come back.
- **Get notified.** Press **Notify me** and you'll be told when to come back. See [Ready notifications](/guides/notifications).
- **Come back to finish.** Your keys stay in your browser, so the next stage only starts while an Underpass tab is open.
- **Don't clear this site's data.** That would delete the vault. Keep the [backup](/guides/recovery#back-up-your-vault).
- **Don't start the same deposit twice.** If your wallet errors after sending, Underpass looks for the deposit on-chain and adopts it. The Bridge button reads **Open deposit** until it does. **Discard** and **Check deposit** on a draft wait 10 minutes after it was prepared and refuse while your wallet has a transaction pending, so a deposit still on its way isn't sent twice or forgotten. A discarded draft whose deposit lands later comes back on its own.
- **Changed your mind?** See [Stop a Keep in Zcash transfer](#stop-a-keep-in-zcash-transfer).

## Choose the wait

**Privacy** on the Keep card sets how long the payout waits for other people's deposits:

| Choice       | Waits for                                   | 0.02 BNB, typically | Hides among                        |
| ------------ | ------------------------------------------- | ------------------- | ---------------------------------- |
| **Standard** | 1 later deposit, 6 hours, a random 1–6 h    | About a day         | At least one deposit after yours   |
| **Full**     | 5 later deposits, 24 hours, a random 1–12 h | 3 to 7 days         | At least five deposits after yours |
| **Fast**     | The ASP's approval only                     | Often under an hour | Possibly no deposit after yours    |

Keep starts on Standard. Choose Full when privacy matters more than speed. The earlier deposits of your size are possible sources in every case, but the closer a withdrawal follows your deposit, the likelier a watcher is to pair the two.

A transfer keeps the wait it started with. One on Full can move to Standard from its own page, and any waiting transfer can **Go fast**.

## Fast mode

Fast sends the payout as soon as the ASP approves the deposit:

- The withdrawal hides among fewer deposits, so it is easier to pair with yours.
- The [privacy receipt](/privacy/receipt) says the crowd was small.
- The ASP review still applies. Nothing skips it.

## Split the payout

Press **Split** on the Keep card to take the deposit out of the pool in 2 to 5 parts instead of one. Pick the number of parts under **Parts**, then add up to 5 shielded Zcash addresses with **+ Add address**.

- **Random sizes.** Each part is a random share of the note, at least 0.005 BNB. No single withdrawal matches your deposit's amount.
- **Random times.** The first part leaves when the wait ends, after the usual random wait. Each later part leaves 30 minutes to 4 hours after the one before.
- **Every address gets at least one part.** With fewer addresses than parts, the extra parts go to addresses picked at random.
- **Each part is its own bridge.** It has its own one-time address, 1Click swap and Zcash payout. The private-shard delay, if on, applies to each part.
- **More fees.** Each part pays its own relayer fee, gas and swap spread.
- **Not faster.** Splitting doesn't shorten the ASP review or the wait. It makes the payout harder to pair, not quicker.
- **BNB only.** Split isn't offered when you pay in USDT.

The transfer shows **Sending in parts** and lists each part with its own stage. Open a part to see its swap and payout. Between parts, **Withdraw the rest to a wallet instead** sends what is left privately to a BNB Chain address and cancels the parts not yet sent. Once the first part has left, the rest can no longer be ragequit.

The amount a smaller deposit can be split into is capped so every part stays above the minimum: 0.02 BNB splits into at most 3 parts, 0.03 BNB or more into 5.

## Pay in USDT

**Pay with → USDT** on the Keep card sends USDT instead of BNB. The minimum is 11 USDT.

- **It goes in as ppUSDT.** Privacy Pools takes USDT through its ppUSDT router: the USDT is lent on Aave and your note holds pool shares. Your wallet asks for a USDT approval first, then the deposit. Underpass checks that both go to the pinned USDT and router contracts.
- **It hides among more deposits.** ppUSDT is the busiest asset in the BNB Chain pool, so the wait usually ends sooner than for BNB.
- **It earns while it waits.** The shares gain Aave yield until the payout.
- **The payout unwraps to USDT.** The relayer withdraws the shares, unwraps them to USDT at the one-time address in the same transaction, and adds a small BNB top-up so that address can pay gas to send the USDT to 1Click. 1Click then swaps USDT → ZEC.
- **Fees.** The relayer takes about 0.25% in ppUSDT, and 1Click's USDT → ZEC spread is usually under 0.5%.
- **Taking it back.** A public ragequit returns **ppUSDT shares**, not USDT, to the wallet you deposited from. Withdrawing privately to an address you paste pays USDT.
- **Recovery.** If a forward is stranded, **Recover USDT** sends it from the one-time address. It needs a little BNB there for gas; Underpass tells you if it is short.

## Stop a Keep in Zcash transfer

While the deposit waits for ASP review or for the crowd, **Don't want to bridge anymore? Withdraw your BNB** on the transfer offers two ways out:

| Withdraw to                 | How it works                                                                                                                                     |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Wallet I deposited from** | A ragequit. Available at any point while it waits. Public: anyone can link the withdrawal to your deposit.                                       |
| **Another wallet**          | Paste a BNB Chain address. The relayer withdraws to it privately, like the normal bridge, minus the relayer fee. Needs the ASP's approval first. |

A withdrawal to another wallet refuses contracts, the pool's own addresses and your one-time addresses. Before 24 hours and 5 later deposits have passed, whichever wait the transfer uses, it asks you to confirm, because a small crowd makes the deposit and the withdrawal easier to pair. Nothing goes to 1Click: the transfer ends at **Withdrawn**, and its [privacy receipt](/privacy/receipt) records how many deposits it hid among.

Sending to the wallet you sent from through **Another wallet** links them as well, just less obviously. Use a fresh address if you want the two kept apart.

## The rate floor

When you press Bridge, Underpass notes the rate it showed you. The swap runs only if 1Click's quote at withdrawal time is within 10% of it. If the rate has fallen further, the transfer waits and checks again every 15 minutes, and its card shows the offer with **Accept** if you'd rather take it. Accepting sets a new floor 2% under that offer.

## When it arrives

NoirWallet shows the ZEC once it syncs. The transfer's page links the relayer withdrawal on BscScan and the 1Click swap. The [privacy receipt](/privacy/receipt) lists every public event the transfer left and what each could be paired with.

## If something goes wrong

| What you see            | What to do                                                                                                                        |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| **Rejected by the ASP** | Choose **Ragequit** to get the BNB back to your wallet, publicly. See [ASP review](/privacy/asp-review#if-a-deposit-is-rejected). |
| **Refunded**            | 1Click returned the BNB to the one-time address. Choose **Recover BNB** on the transfer page and send it to a fresh address.      |
| **Needs attention**     | Read the message on the transfer page and choose **Try again**. See [Troubleshooting](/guides/troubleshooting).                   |
