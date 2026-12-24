# Verify a transfer

<p class="lead">Every step of a transfer leaves a public record. The transfer page lists them under <b>On-chain proof</b>, each linked to its explorer, and <b>Copy as table</b> copies them as a markdown table.</p>

::: warning The proof links your deposit to your payout
Together, these links show which deposit paid which payout: the one thing the transfer hides. The list is closed until you choose **Show**, and **Copy as table** asks you to confirm. Share it only when you mean to give up that privacy, such as a demo with test funds.
:::

## What the proof lists

### Keep in Zcash (BNB → ZEC)

| Step                       | Chain        | Where to check                                     |
| -------------------------- | ------------ | -------------------------------------------------- |
| Pool deposit               | BNB Chain    | BscScan: a deposit to the Privacy Pools entrypoint |
| Relayed withdrawal         | BNB Chain    | BscScan: sent by the 0xbow relayer, not by you     |
| Forward to 1Click          | BNB Chain    | BscScan: from the one-time address                 |
| 1Click swap (confidential) | NEAR Intents | NEAR Intents explorer, by deposit address          |
| Shielded ZEC payout        | Zcash        | Zcash explorer: a shielded transaction             |

With the [private-shard hold](/privacy/timing-and-amounts), a second swap, **Private payout swap**, replaces the direct payout.

### Bring back (ZEC → BNB)

| Step                       | Chain        | Where to check                            |
| -------------------------- | ------------ | ----------------------------------------- |
| Shielded ZEC payment       | Zcash        | Zcash explorer                            |
| 1Click swap (confidential) | NEAR Intents | NEAR Intents explorer, by deposit address |
| Pool deposit               | BNB Chain    | BscScan: from the one-time address        |
| Withdraw                   | BNB Chain    | BscScan: sent by the 0xbow relayer        |

A stopped transfer adds **Private withdrawal**, **Ragequit** or **Recovery**.

## What each check proves

- **The relayed withdrawal** comes from the relayer, and its recipient is a fresh one-time address. Nothing on-chain links it to the pool deposit: the zero-knowledge proof shows only that _some_ approved deposit was spent.
- **The 1Click swap** shows on the NEAR Intents explorer under its deposit address. The swap itself settles on NEAR's private shard, so the explorer shows the deposit and the payout, not the trade between them.
- **The ZEC payout** is a shielded transaction. The explorer confirms it was mined; the recipient and amount stay encrypted.

## What the proof leaves out

The proof never includes your Zcash address or the private NEAR account used by the hold. Those would link more than the chains show.

::: warning Sharing the proof links your steps
Each step on its own pairs with many others. The table puts them side by side, so anyone who sees it knows they belong to one transfer. Share it only for a demo or an audit, and use a wallet you don't mind being linked.
:::
