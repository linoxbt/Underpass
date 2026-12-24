# Quickstart

<p class="lead">Keep BNB in shielded Zcash in a few minutes of clicks. The transfer itself then runs for a few days while your deposit gains an anonymity set.</p>

## Before you start

You need:

- **A regular BNB Chain wallet** (an EOA) such as MetaMask, Rabby or Trust Wallet, holding at least **0.02 BNB plus about 0.0005 BNB for gas**. Smart-contract wallets can't be used; see [Wallets](/guides/wallets#bnb-chain-wallet).
- **A shielded Zcash address** to receive ZEC: a unified address starting `u1`. [NoirWallet](/guides/wallets#zcash-wallet-noirwallet) gives you one and fills it in for you.

::: tip Use a round-ish amount carefully
Distinctive amounts like 0.0731 BNB are easy to pair with their withdrawal. Underpass warns you about them. Common amounts like 0.02 or 0.05 BNB blend in better.
:::

## Keep in Zcash in five steps

<ol class="steps">
<li>Open <a href="/app/keep">the app</a> and choose <strong>Connect BNB wallet</strong>. Switch to BNB Chain if asked.</li>
<li>Choose <strong>Unlock</strong> and sign the two messages your wallet shows. The first opens your encrypted vault; the second derives your Privacy Pools keys. Neither costs anything or sends a transaction.</li>
<li>Enter an amount of at least 0.02 BNB. Connect NoirWallet in the header, or paste a <code>u1…</code> address into the recipient field.</li>
<li>Check the quote: the ZEC you'll receive, the relayer fee, and the release rule (5 deposits · 24 h).</li>
<li>Choose <strong>Keep in Zcash</strong> and confirm in your wallet. The first time, your wallet may ask for two transactions: a one-time pool registration and the deposit.</li>
</ol>

The card then shows your transfer's stages. Progress is saved, so you can close the tab, but the transfer only moves while Underpass is open. Press **Notify me when it's ready** to hear when to come back.

## What happens next

| Stage                        | Typical time                     |
| ---------------------------- | -------------------------------- |
| Depositing into the pool     | Under a minute                   |
| Waiting for ASP review       | Usually under an hour            |
| Waiting for more deposits    | At least 24 h, often 3 to 6 days |
| Relayer withdrawing and swap | 5 to 10 minutes                  |
| Delivered                    | ZEC is in your shielded wallet   |

The anonymity set wait depends on how busy the pool is. See [The anonymity wait](/privacy/anonymity-wait) for how to estimate it.

::: warning Come back to finish
Your keys never leave your browser, so the last step runs only while an Underpass tab is open. Turn on [ready notifications](/guides/notifications) and you'll be told when to come back.
:::

## Next steps

- [Back up your vault](/guides/recovery#back-up-your-vault) so a cleared browser can't strand funds.
- [Track your transfer](/guides/tracking) from the Keep page or Activity.
- Going the other way? See [Bring back shielded ZEC to BNB](/guides/bring-back).
