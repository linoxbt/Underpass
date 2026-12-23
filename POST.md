Underpass moves money between BNB Chain and your own shielded Zcash without linking the two wallets.

It's for someone paid in BNB who cashes out to their own shielded Zcash address. Today a bridge or swap leaves a public trail on BscScan, so the payer's history becomes their Zcash balance.

What it did, on mainnet:

- Dec 18: 0.02 BNB went into Privacy Pools on BNB Chain. https://bscscan.com/tx/0x1ecccc99425616b85eb2e58d30971480466c515eb0c6eb7bd4938541943c4167
- Dec 22, after 7 more deposits: the relayer withdrew it to a fresh address. None of the 4 addresses that carried it out is the depositing wallet. https://bscscan.com/tx/0x7d933903f458d7a06fa86aa49fec210bf98fa5b884f6b99eeeadf06ff24120f7
- It crossed a NEAR Intents swap with confidentiality `advanced` and 1Click delivered 0.01415297 ZEC into Zcash's shielded pool. https://blockchair.com/zcash/transaction/53ee577edf2fa915d4fbfb41775ada67549f0770a33c9f0792bf65638d8ac644
- 119 earlier deposits could have funded that withdrawal; 40 were the same 0.02 BNB. A direct swap with no pool traces to 1 wallet.
- 37 of 37 bad inputs refused before paying or signing. 37 hourly NEAR status runs kept, 4 of them during 1Click outages.

Simulated: the unit tests and the fork test. Not shown yet: bridge in (ZEC → BNB) with real funds.

Try to link them, no wallet: https://underpass.linoxbt.tech/app/trace
Check it: `pnpm verify`
Code: https://github.com/linoxbt/Underpass

@near_intents @noir_wallet @ShieldedLabs @0xbowio
