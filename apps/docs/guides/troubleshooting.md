# Troubleshooting

<p class="lead">The messages you may see, what causes them, and what to do.</p>

## Before you start

### "Not enough BNB"

Your balance doesn't cover the amount plus the gas reserve. The reserve follows the live gas price and is at least 0.0005 BNB, so a 0.02 BNB transfer needs about 0.0205 BNB. Lower the amount or add BNB. See [The gas reserve](/guides/fees#the-gas-reserve).

### "Minimum 0.02 BNB"

The pool contract refuses smaller deposits. See [The 0.02 BNB minimum](/guides/fees#the-0-02-bnb-minimum).

### "Shielded address only"

The recipient is a transparent Zcash address (`t1…`). Use a unified address (`u1…`) from a shielded wallet.

### "This wallet is a smart contract"

Underpass needs a regular wallet (an EOA). Smart-contract wallets can't promise the same signature every time, so they can't reopen the vault. See [Regular wallets only](/guides/wallets#regular-wallets-only).

### "Registration check failed … HTTP request failed"

A public BNB Chain RPC refused a request. Underpass retries each request five times with growing pauses and then tries a second RPC, so this should now be rare. Wait a moment and try again. If it keeps happening, your network may be blocking the RPC.

## During a transfer

### The deposit stays at "Depositing"

Check the deposit on BscScan from the transfer's **Details**.

- **Mined:** Underpass moves on within a minute. If the RPC can't read the receipt, the status says _Can't reach BNB Chain right now. Retrying_, and Underpass checks the ASP's records instead; a deposit the ASP lists is accepted as mined.
- **Not found after 30 minutes:** the wallet probably dropped or cancelled it. The transfer stops with a message saying no BNB left your wallet for it.

### My wallet asks me to deposit again

Cancel it if your first deposit went through. Check your wallet's history or BscScan. Underpass adopts a deposit your wallet sent even when the page never heard back, and the main button reads **Open deposit** until it does. Don't press **Check deposit** on a draft whose deposit you can't find on-chain unless you want to send it.

### "Another Underpass tab is working on this transfer"

Each transfer runs in one tab at a time, so two tabs can't act on it twice. Close the other tab, or leave this one to wait.

### "Checking" for a long time

Most deposits are approved within an hour, and review can take up to 7 days. Nothing in Underpass can speed it up. See [ASP review](/privacy/asp-review).

### "Waiting" for days

This is expected on a quiet pool. Standard needs 6 hours and 1 later BNB deposit at least as large as yours; Full needs 24 hours and 5. A transfer on Full can move to Standard from its own page. See [The anonymity wait](/privacy/anonymity-wait) to estimate when yours ends.

### "Needs attention"

A step failed in a way Underpass won't retry by itself. The transfer page shows the reason. Choose **Try again from "…"**. Your saved progress is kept, so retrying never sends a second deposit or signs a second transfer.

### "Couldn't read the pool … Trying again in 2 minutes"

While a transfer waits for the ASP or the anonymity wait, Underpass only reads. If a read fails (a busy BNB node, a slow ASP), it tries again on its own every 2 minutes. Nothing has moved and nothing needs doing. A transfer that showed **Needs attention** for this reason before the fix resumes by itself the next time you open Underpass.

### A swap quote expired or 1Click was unavailable

Underpass retries 1Click outages every minute. Relayer fee quotes last about 60 seconds, so a slow proof means a fresh quote is fetched automatically.

## Wallets

### The Zcash wallet disconnects when I refresh

Underpass reconnects the last wallet on load. If NoirWallet was locked at that moment, the reconnect fails and the wallet is forgotten; unlock it and connect again.

### I see no transfers

Transfers are stored encrypted in this browser. Unlock with the same BNB wallet you used. In a different browser, [restore your backup](/guides/recovery#restore-a-backup).

## Still stuck

Open the transfer page and note the stage, the status line and the transaction links. Those identify exactly where the transfer is.
