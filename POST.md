Underpass moves money between BNB Chain and Zcash without leaving a public link between the wallet it left and the wallet it reached.

It's for a freelancer paid in BNB who doesn't want clients to see where the money goes. Today the cost is a public trail: any client can follow a bridge to their savings on BscScan. The alternative is an exchange that takes their identity and a fee.

What it did during the contest, all on mainnet:

- A test deposit through the live app joined the Privacy Pools pool on BNB Chain: 0.02 BNB, alongside 116 earlier deposits. https://bscscan.com/tx/0xbec85837c5ff06f4525b6e53ca98db7df14cc74a413b0ad6c0c7aaced43d4334
- The baseline, a direct swap with no pool, traces to 1 wallet. https://bscscan.com/tx/0x3722a919a79f72c2f4231e5ccd94dbdef07d366b53f3b7360fb41adfe553e276
- NEAR Intents confidential run: 4 NEAR transactions, all succeeded. https://nearblocks.io/txns/7okiX5yPTRH2ck5Rec5HaFW6mt6vBn517MV3d59Y6iFz
- That run paid 0.01040171 ZEC into Zcash's shielded pool. https://blockchair.com/zcash/transaction/808acd4ee0998d45bc4f22b2ce281936e67c3cfae55c27e0a2056e0546e06d68
- 1,319 unit tests pass, and 3 failed live runs from day one are kept in the repo. https://github.com/linoxbt/Underpass/tree/main/evidence/runs

Simulated: the unit tests, which fake the chain and services, and the fork test, which runs on a local copy of BNB Chain. Not shown yet: the test deposit's payout, which waits for the pool's 24-hour gate.

Try it (no wallet): https://underpass.linoxbt.tech/app/bridge
Check it: `pnpm verify`
Code: https://github.com/linoxbt/Underpass

@BNBCHAIN @0xbowio @NEARProtocol @Zcash
