Underpass moves money between BNB Chain and Zcash without leaving a public link between the wallet it left and the wallet it reached.

It's for a freelancer paid in BNB who doesn't want clients to see where the money goes. Today the cost is a public trail: any client can follow a bridge to their savings on BscScan. The alternative is an exchange that takes their identity and a fee.

What it did during the contest, all on mainnet:

- A real bridge out through the live app: 0.02 BNB went into Privacy Pools on BNB Chain on Dec 18. https://bscscan.com/tx/0x1ecccc99425616b85eb2e58d30971480466c515eb0c6eb7bd4938541943c4167
- Four days and 7 other deposits later, the relayer withdrew it to a fresh address. None of the 4 addresses that carried it out is the depositing wallet. https://bscscan.com/tx/0x7d933903f458d7a06fa86aa49fec210bf98fa5b884f6b99eeeadf06ff24120f7
- It crossed through a confidential NEAR Intents swap (4 NEAR transactions, all succeeded) and arrived as 0.01427297 ZEC in Zcash's shielded pool. https://blockchair.com/zcash/transaction/53ee577edf2fa915d4fbfb41775ada67549f0770a33c9f0792bf65638d8ac644
- 119 earlier deposits could have funded that withdrawal; 40 of them were the same 0.02 BNB. The baseline, a direct swap with no pool, traces to 1 wallet.
- A frozen set of 37 bad inputs (transparent addresses, tampered quotes, wrong payout intents): all 37 refused. One finding for NEAR: 1Click's quote signature does not cover the confidentiality field; Underpass checks it anyway.
- 37 hourly NEAR status runs on mainnet, kept with the 4 that caught 1Click's quoting outages.

Simulated: the unit tests, which fake the chain and services, and the fork test, which runs on a local copy of BNB Chain. Not shown yet: bridge in (ZEC → BNB) with real funds.

Try it (no wallet): https://underpass.linoxbt.tech/app/bridge
Check it: `pnpm verify`
Code: https://github.com/linoxbt/Underpass

@BNBCHAIN @0xbowio @NEARProtocol @Zcash
