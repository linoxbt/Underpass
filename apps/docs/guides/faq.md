# FAQ

## General

### Is Underpass custodial?

No. Keys are made and kept in your browser, encrypted with your wallet's signature, and every transaction is signed in your browser or wallet. No Underpass server holds funds or keys. Underpass does run a few small functions: a relay for 1Click quotes and status checks (it adds the partner key), a USDT exit quote relay, pool statistics, and optional notifications. The relays see your IP address and the addresses they forward.

### Is it a transfer?

It moves money between BNB Chain and shielded Zcash, but the point is what it hides: which BNB wallet funds which Zcash wallet, and which Zcash savings pay which BNB Chain address. It does not hide that a transfer happened, or the amounts on BNB Chain. See the [privacy model](/privacy/model).

### Does Underpass charge a fee?

No. You pay the relayer's 0.10% plus gas, the swap's costs inside the 1Click quote, and BNB Chain gas. See [Fees](/guides/fees).

## Timing

### Must ASP review take up to 7 days?

No. Seven days is the longest it can take, not the usual time. Privacy Pools' documentation says most deposits are approved within an hour. Only a deposit flagged for a closer look takes longer. See [ASP review](/privacy/asp-review).

### Can the ASP review be made faster?

Not by Underpass or by you. 0xbow runs the ASP, and the pool contract only accepts a private withdrawal of an approved deposit. No setting or fee changes that.

### Why does a transfer take days?

Because of the anonymity wait, not the ASP. Underpass waits for other people's deposits so yours isn't the only one a watcher could pair with the withdrawal. Standard waits for one and 6 hours, usually about a day in all. Full waits for five and 24 hours, usually 3 to 7 days. See [The anonymity wait](/privacy/anonymity-wait).

### Can I skip the anonymity wait?

For a Bring back note, Withdraw lets you leave early, with a warning. A Keep in Zcash transfer always waits for the wait, because leaving early would make the payout easy to trace.

### Do I need to keep the tab open?

No. Progress is saved, and with [ready notifications](/guides/notifications) on, Underpass tells you when the transfer is ready. Then open it, unlock and keep the tab open for a few minutes while it finishes.

### Why can't it finish on its own?

The withdrawal needs your note's keys and a proof built against the ASP's latest list, so it can't be prepared in advance. A server that finished it for you would hold your keys and see which deposit became which payout. Underpass keeps the keys in your browser instead.

## Amounts

### Why is the minimum 0.02 BNB?

The Privacy Pools contract enforces it on-chain. Only 0xbow can change it.

### Which amounts are most private?

Common amounts blend in. A distinctive amount like 0.0731 BNB can be matched to its withdrawal. Underpass warns you when an amount stands out.

## Wallets

### Which BNB wallets work?

Any regular wallet (EOA) with a browser extension or its own browser: MetaMask, Rabby, Trust Wallet, Coinbase Wallet and others. Smart-contract wallets don't. See [Wallets](/guides/wallets).

### Can I receive ZEC in a wallet other than NoirWallet?

Yes, for a Keep in Zcash transfer. Paste any unified address. Bring back needs NoirWallet to pay from its shielded balance.

### What if I clear my browser?

The vault is deleted from that browser. Restore it from your [encrypted backup](/guides/recovery) with the same wallet.
