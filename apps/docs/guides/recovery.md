# Backups and recovery

<p class="lead">Your transfers and one-time keys live in your browser, encrypted. A backup protects them from a cleared browser, and every stage of a transfer has a way back.</p>

## What your browser stores

Underpass keeps an encrypted vault in your browser's IndexedDB. It holds:

- your transfers and their progress,
- the one-time BNB keys each transfer uses,
- your Privacy Pools account, including each deposit's secret.

The vault is encrypted with a key derived from your BNB wallet's signature. Nobody, including Underpass, can read it without that wallet.

::: danger Clearing site data deletes the vault
If you clear this site's data, use a private window that closes, or switch browsers, the vault is gone from that browser. Funds sitting on a one-time address mid-transfer can then only be recovered from a backup.
:::

## Back up your vault

<ol class="steps">
<li>Open <strong>Settings</strong> from the menu and unlock. With no BNB wallet connected, Settings backs up the payments this browser keeps, sealed with a passphrase you choose.</li>
<li>Choose <strong>Download encrypted backup</strong>. A file named <code>underpass-vault-….json</code> downloads.</li>
<li>Keep it somewhere private. It holds only ciphertext, but with your wallet's signature it opens your one-time keys.</li>
</ol>

Download a fresh backup after starting each transfer you care about.

## Restore a backup

<ol class="steps">
<li>Open Underpass in the new browser, connect the <strong>same BNB wallet</strong> and unlock.</li>
<li>In <strong>Settings</strong>, choose <strong>Restore from backup</strong> and pick the file.</li>
<li>Restored unfinished transfers are <strong>paused</strong>. Choose <strong>Resume in this browser</strong> on each, but only if no other browser is still working on it.</li>
</ol>

Records already in this browser are kept; only missing ones are added.

## Ways back at each stage

| Situation                                | How to recover                                                                                                                                                                                               |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Deposit rejected by the ASP              | **Ragequit** returns the BNB from the pool. Keep in Zcash: to the wallet that deposited. Bring back: to the one-time address.                                                                                |
| Still waiting, and you want out          | Keep in Zcash: **Withdraw your BNB** to the depositing wallet (ragequit, public) or, once approved, privately to another wallet. Bring back: **Take it back publicly**, or **Exit privately** from the pool. |
| 1Click refunded a Keep in Zcash transfer | The BNB is on the one-time address. **Recover BNB** sends it to an address you choose.                                                                                                                       |
| Ragequit of a Bring back note            | The BNB is on the one-time address. **Recover BNB** sends it on.                                                                                                                                             |
| 1Click refunded a Bring back transfer    | ZEC returns to your shielded refund address.                                                                                                                                                                 |
| A step failed                            | **Try again from "…"** retries from the stage that failed, with everything saved so far.                                                                                                                     |
| You need to act outside Underpass        | On the transfer page, open **One-time key** and **Show key**. Import the key into a wallet to move the funds yourself.                                                                                       |

::: warning Recovering to your own wallet links it
Sending recovered BNB to the wallet you sent from links the two publicly. Choose a fresh address unless you no longer need the privacy.
:::

## Why deposits survive a crash

Before a deposit is sent, Underpass saves the prepared note, including its deposit secret, in the vault. The deposit secret is what allows a ragequit if the ASP rejects the deposit, and the pool can't recover it for you. So a reload or crash at any moment leaves you able to finish or reclaim the deposit.
