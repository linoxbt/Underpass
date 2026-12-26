# Withdraw

<p class="lead">Withdraw a Bring back note from the pool to any BNB address, through a relayer, so nothing ties the address to your Zcash payment.</p>

## When you can exit

A note can leave privately when both are true:

1. The ASP has **approved** the deposit.
2. The **anonymity wait** is over: as many later BNB deposits as you pick under **Deposits**, 1 to 10, and at least 6 hours.

The Withdraw page shows the wait's progress for each note: **Later deposits** (for example 1 / 3), the note's **Age**, and when the **Wait** ends.

## Exit

<ol class="steps">
<li>Open <strong>Withdraw</strong> at the top of <strong>Activity</strong>, or choose <strong>Exit privately</strong> on a transfer that is <em>In the pool</em>.</li>
<li>Enter the recipient: a BNB address that has never been linked to you. A brand-new address is best.</li>
<li>Choose <strong>Exit</strong>. Your browser builds a zero-knowledge proof, then the relayer submits the withdrawal and pays the gas.</li>
</ol>

The relayer's fee, 0.10% plus gas, comes out of the note. The rest arrives at the recipient, usually within a couple of minutes.

## Receive USDT instead of BNB

Pick **USDT** next to **To** and the same exit pays the recipient in USDT on BNB Chain. The relayer withdraws the note, swaps the BNB for USDT through the Privacy Pools swap contract, and pays the recipient, all in one transaction. Nothing touches your wallet, and the recipient never holds BNB.

- **Price.** The swap quote comes from LI.FI with up to 1% slippage. The transaction reverts, and the note stays unspent, if the swap would pay less than the quoted minimum.
- **Fee.** The relayer's fee plus a small gas buffer. Any BNB left over from the buffer goes to the recipient. Underpass refuses a quote whose fee is over 5% of the note.
- **Size.** The relayer swaps notes up to its published limit (0.44 BNB on December 20, 2026). Exit a larger note as BNB.
- **Privacy.** Underpass fetches the LI.FI quote through its own server, so LI.FI sees the recipient and amount but not your IP. Both are public on chain once the exit lands anyway.

## Recipients Underpass refuses

Some addresses would publicly link the exit back to its deposit, or might lose the funds. Underpass refuses:

- **This browser's one-time addresses.** They paid into the pool publicly, so exiting to one links the deposit and the withdrawal.
- **The pool's own contracts** and the **zero address**.
- **Contracts that may not accept BNB.** Smart-account wallets (EIP-7702) are allowed.

Your connected wallet is allowed, with a warning: a fresh address keeps the exit unlinked from it.

## Exiting before the wait ends

You can tick **Withdraw early** to leave before the wait ends. The exit still works, but with fewer later deposits your withdrawal is easier to pair with your deposit by timing. The [privacy receipt](/privacy/receipt) records how small the crowd was.

## If the relayer doesn't answer

If the relayer errors without saying whether it sent the withdrawal, Underpass waits 10 minutes before allowing another try, so the same note isn't withdrawn twice. A withdrawal that reverted can be retried at once. While a withdrawal is with the relayer, the page shows **Exit to … is with the relayer…** and Underpass settles it in the background, after a reload too.
