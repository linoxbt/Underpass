# Limits

What Underpass has not shown, what is simulated, and what it does not claim. Every number in the README comes from `evidence/claims.json`; anything not marked VERIFIED there is not claimed.

## Not shown yet

- **The throwaway test deposit's payout.** The live app's test deposit (0.02 BNB, Dec 22, 2026) is in the pool and its withdrawal waits out the anonymity wait (24 hours, 5 later deposits, then a random 1–12 hours). That claim, `test_deposit_unlinked`, is UNVERIFIED. The end-to-end Keep in Zcash that is shown (`evidence/chain/bridge-out/`) is the project owner's own, Dec 18–22.
- **The owner's Keep in Zcash transfer is now linked in public by its own receipt.** It is published with the owner's consent. Showing its deposit next to its withdrawal ties that one transfer to the owner's wallet; no Zcash recipient address is published.
- **The crowd numbers are counts of deposits, not a proof of anonymity.** 73 BNB deposits made before the withdrawal could have funded it, and 30 of them were the same 0.02 BNB. Deposits taken back in public by then are left out; notes already spent privately can't be told apart, so some of the 73 may have been empty. Someone matching amount and timing has fewer candidates than 73.
- **The payout amount on Zcash.** Blockchair shows 1427297 zats entering the shielded pool in the payout transaction; 1Click reports 1415297 delivered. The difference stays inside the shielded part, which no explorer can read.
- **The Dec 22 NEAR and Zcash records show that the transactions exist, not what is hidden inside them.** `pnpm verify` confirms the four NEAR transactions succeeded and that the Zcash payout moved 0.01040171 ZEC into the shielded pool. The amounts inside a confidential intent and the Zcash recipient are not public, so no explorer can confirm them. The run had first recorded 0.01028171 ZEC, which was the quote's estimate, not the amount paid.
- **That run skipped the pool.** It sent BNB from a one-time wallet straight into 1Click, so it proves the NEAR and Zcash legs, not the unlinking. It is the baseline in `evidence/baseline/`.
- **The Bring back transfer (ZEC → BNB) is paid, not finished.** On Dec 23 NoirWallet paid 0.01329954 ZEC with no transparent input (`evidence/chain/browser-2026-12-23/3-hold-in.json`). It is held on NEAR's private shard for a random 2–12 hours; the 0.02 BNB it buys has not reached the pool yet, and no note from it has been withdrawn.
- **The Pocket has paid people, not the pool.** It took 0.015 ZEC from NoirWallet on Dec 23 and 62 minutes later paid three people 1.00, 2.00 and 3.00 USDT (`evidence/chain/pay-people/payouts.json`). Those payments come from the NEAR Intents contract on BNB Chain, not from a Privacy Pools note. It has not held for two hours and spent into the pool yet.
- **The largest group paid with real funds is three people.** Lists of up to 20, and the random wait before each person, are built and unit-tested but have not run with real funds. The three payments of Dec 23 landed within 8 minutes of each other, which is enough to guess that one payer made them.
- **Pay links and invoices** are built and unit-tested, but no link has been paid with real funds.
- **USDT pay-in, split withdrawals and Withdraw** are built and unit-tested, never run with real funds.
- **The chain test on a mainnet fork** (`tests/chain/fork-deposit-ragequit.cjs`) did not pass in this round: on Dec 23, 2026, NEAR Intents' 1Click service was not quoting any pair, so the app never reached the deposit step (`evidence/runs/*-chain-fork-FAIL.json`). 1Click was quoting again by 10:19 UTC, but the test has not been rerun: it needs anvil to fork BNB Chain, which this build environment lacks.

## Simulated or mocked

- **Unit tests** (1,661) use in-memory fakes for the chain, 1Click, the ASP and the relayer. They test Underpass's own rules (state machine, withdrawal wait, split plan, quote and intent checks, address codecs), not those services.
- **The chain test runs on a local fork** of BNB Chain mainnet (anvil). The wallet is a fresh key with fork-only BNB. 1Click, the ASP, the relayer and the proving circuits it calls are the real services.
- **Testnet cannot bridge.** Privacy Pools has no BNB Chain testnet deployment and 1Click serves no testnet chains.

## Out of scope

- Proving that 1Click ran a swap confidentially. Underpass asks for `advanced`, refuses a quote that says otherwise and shows what 1Click's status reports, but 1Click's signature doesn't cover that field.
- Hiding that a bridge happened, the amounts on BNB Chain, or a user's IP address from the RPC, ASP, relayer, 1Click and the site host. See the threat model in the README.
- Timing correlation on a quiet pool: the BNB pool takes in about one deposit a day, so the withdrawal can be paired with the payout by timing, at best among the deposits made in the meantime.
- Finishing a bridge while the user is away. Proofs need the ASP's latest root and the user's keys, so the last step needs the user to open the app (a push notification says when).

## Not audited

- No third-party audit of Underpass's code, its state machine or its handling of keys in the browser.
- Underpass deploys no contracts. It relies on the official Privacy Pools v2 contracts (0xbow), NEAR Intents 1Click and Zcash; their audits, if any, are theirs.
- `evidence/frozen/receipts.json` was written on Dec 23, 2026, after the Dec 22 runs, not before them. `evidence/frozen/refusals.json` was written before its first run; its two amendments, made after that run, are logged inside it with the reason and the run that prompted each.
- **The private-shard hold** is on at underpass.linoxbt.tech. A build of this repo has it off unless `NEXT_PUBLIC_ENABLE_HOLD=true`.
