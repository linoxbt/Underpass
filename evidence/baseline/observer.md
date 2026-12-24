# What an observer can still link

The method: start from public data only (BscScan, the ASP's public event snapshot, NearBlocks, Blockchair) and try to get from the depositing BNB wallet to the Zcash payout. The worked example is the Dec 18 bridge out in [`../runs/bridge-out.json`](../runs/bridge-out.json). Every number below is a claim in [`../claims.json`](../claims.json), rechecked by `pnpm verify`. The crowd counts include the owner's own deposits (this one and the Dec 22 test deposit). The [trace page](https://underpass.linoxbt.tech/app/trace) runs the same steps in a browser.

## Without the pool (the baseline)

A wallet pays 1Click straight ([`bsc-direct-swap.json`](../chain/bsc-direct-swap.json)). The deposit to 1Click's address is signed by the wallet holding the money, so there is exactly **1** candidate sender, and 1Click's status ties that deposit address to the payout. An observer needs one lookup.

## Through Underpass

| Step                          | Public                                                              | What it can be paired with                                                                                                                                                       |
| ----------------------------- | ------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Pool deposit, Dec 18       | The wallet, the pool, 0.02 BNB, the time                            | Nothing past the pool. **111** BNB deposits were already in it.                                                                                                                  |
| 2. Relayed withdrawal, Dec 22 | The relayer as sender, a fresh one-time recipient, 0.019999919 BNB  | Any deposit before it large enough to fund it and not named by a ragequit: **72**, of which **29** were exactly 0.02 BNB. **7** deposits came in between.                        |
| 3. Forward to 1Click          | The one-time address pays 1Click's deposit address, 5 seconds later | The withdrawal, because it is the same address. This link is public.                                                                                                             |
| 4. Swap on NEAR Intents       | 4 NEAR transactions                                                 | Confidentiality "advanced", by 1Click's word. NearBlocks still shows the Zcash withdrawal intent, recipient and amount included, and 1Click's public status names the recipient. |
| 5. Zcash payout               | 1Click's transparent address pays into the shielded pool            | The swap, by timing and by 1Click's status. The recipient is shielded on Zcash, but 1Click's status and NearBlocks name it (step 4).                                             |

**Result:** of the 3 addresses on the payout path (the relayer, the one-time recipient, which also sends the forward, and 1Click's deposit address), **0** is the depositing wallet. The check reads who sent each transaction; a keyless node can't list transfers into those addresses, so it does not rule out one from the depositing wallet. The chain links step 2 to step 5. It does not link step 1 to step 2.

## What still leaks

- **Timing and amount.** On a pool with about 1 deposit a day, an observer who matches sizes and dates has far fewer than 72 candidates: 29 share the amount, and notes already spent privately can't be subtracted from either number. The 47 earlier deposits that ragequits name are already left out.
- **1Click's public status** shows anyone which one-time address paid which Zcash address. The relayer sees the recipient and the IP address that asked.
- **This transfer is public on purpose.** The owner published both ends in this folder. A user's transfer has no such record.
