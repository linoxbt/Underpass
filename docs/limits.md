# Limits

What Underpass has not shown, what is simulated, and what it does not claim. Every number in the README comes from `evidence/claims.json`; anything not marked VERIFIED there is not claimed.

## Not shown yet

- **A full bridge out through the pool, end to end, in public.** The live app's test deposit (0.02 BNB, Dec 22, 2026) is in the pool. Its withdrawal waits for the anonymity gate (24 hours, 5 later deposits, then a random 1–12 hours). Until it lands, nothing on chain shows that its payout carries no link to the deposit wallet. That claim, `payout_unlinked`, is UNVERIFIED.
- **The owner's own bridge out (Dec 22) is not used as evidence.** Publishing its deposit next to its payout would link the owner's wallet to their Zcash address, which is the exact link Underpass exists to hide. Public receipts come only from throwaway wallets.
- **The Dec 22 NEAR and Zcash records show that the transactions exist, not what is hidden inside them.** `pnpm verify` confirms the four NEAR transactions succeeded and that the Zcash payout moved 0.01040171 ZEC into the shielded pool. The amounts inside a confidential intent and the Zcash recipient are not public, so no explorer can confirm them. The run had first recorded 0.01028171 ZEC, which was the quote's estimate, not the amount paid.
- **That run skipped the pool.** It sent BNB from a one-time wallet straight into 1Click, so it proves the NEAR and Zcash legs, not the unlinking. It is the baseline in `evidence/baseline/`.
- **Bridge in (ZEC → BNB) with funds,** USDT pay-in and payout, split withdrawals and private exit: built and unit-tested, never run with real funds.
- **The chain gate on a mainnet fork** (`tests/chain/fork-deposit-ragequit.cjs`) did not pass in this round: on Dec 23, 2026, NEAR Intents' 1Click service was not quoting any pair, so the app never reached the deposit step (`evidence/runs/*-chain-fork-FAIL.json`). It needs a rerun once 1Click quotes again.

## Simulated or mocked

- **Unit tests** (1,319) use in-memory fakes for the chain, 1Click, the ASP and the relayer. They test Underpass's own rules (state machine, withdraw gate, split plan, quote and intent checks, address codecs), not those services.
- **The chain gate runs on a local fork** of BNB Chain mainnet (anvil). The wallet is a fresh key with fork-only BNB. 1Click, the ASP, the relayer and the proving circuits it calls are the real services.
- **Testnet cannot bridge.** Privacy Pools has no BNB Chain testnet deployment and 1Click serves no testnet chains.

## Out of scope

- Hiding that a bridge happened, the amounts on BNB Chain, or a user's IP address from the RPC, ASP, relayer, 1Click and the site host. See the threat model in the README.
- Timing correlation on a quiet pool: the BNB pool takes in about one deposit a day, so the withdrawal can be paired with the payout by timing, at best among the deposits made in the meantime.
- Finishing a bridge while the user is away. Proofs need the ASP's latest root and the user's keys, so the last step needs the user to open the app (a push notification says when).

## Not audited

- No third-party audit of Underpass's code, its state machine or its handling of keys in the browser.
- Underpass deploys no contracts. It relies on the official Privacy Pools v2 contracts (0xbow), NEAR Intents 1Click and Zcash; their audits, if any, are theirs.
- The frozen set in `evidence/frozen/` was written on Dec 23, 2026, after the Dec 22 runs, not before them.
