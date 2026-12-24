# Limits

What Underpass has not shown, what is simulated, and what it does not claim. Every number in the README comes from `evidence/claims.json`; anything not marked VERIFIED there is not claimed.

## Not shown yet

- **The throwaway test deposit's payout.** The live app's test deposit (0.02 BNB, Dec 22, 2026) is in the pool and its withdrawal waits out the anonymity wait (24 hours, 5 later deposits, then a random 1–12 hours). That claim, `test_deposit_unlinked`, is UNVERIFIED. The end-to-end Keep in Zcash that is shown (`evidence/chain/bridge-out/`) is the project owner's own, Dec 18–22.
- **The owner's Keep in Zcash transfer is now linked in public by its own receipt.** It is published with the owner's consent. Showing its deposit next to its withdrawal ties that one transfer to the owner's wallet. The repo prints no Zcash address, but anyone who looks up its published 1Click deposit address on 1Click's public status page, or its NEAR transaction on NearBlocks, sees the Zcash address it paid. So the owner's Zcash address is public too.
- **Where any withdrawal went is public.** 1Click's status page needs no key: given a swap's deposit address (public on BNB Chain as the forward's recipient) it returns the Zcash recipient and the refund address. NearBlocks shows the same recipient inside the intent. The pool hides which deposit funded a withdrawal; it does not hide where the withdrawal went. The same holds for Bring back and the Pocket: 1Click's status for the Zcash payment names the BNB address or private account it paid, so the hold hides timing on chain but not from someone who asks 1Click.
- **0xbow runs both the ASP and the relayer.** The app checks a deposit's approval with the ASP from the user's IP, and the withdrawal is relayed from the same IP. With about one deposit a day, that IP can tie a deposit to its withdrawal. Withdrawing from another network (a VPN or Tor) breaks that link; the app's sync position, kept in the vault, may still tie sessions together.
- **The Pocket's payouts are tied to it by 1Click, not by the chain.** The three USDT payments of Dec 23 come from NEAR Intents' contract. That they were the Pocket's rests on the run record and 1Click's status, not on a public transfer between them.
- **NoirWallet's Shield leaves a timing trail.** On Dec 23 the test wallet's transparent address shielded its ZEC minutes before the two payments from the shielded pool (`evidence/chain/browser-2026-12-23/1-shield.json`). Someone watching that address can guess it paid.
- **WalletConnect's servers (Reown) see the visitor's IP once WalletConnect is used:** opened in the wallet list, or remembered as the last wallet. Several other services see it too; Underpass has no mixnet. See the security page.
- **1Click's quote signature doesn't cover the confidentiality level.** Underpass checks the unsigned echo before a swap and 1Click's status after it. A downgrade to `public` in transit would show only in that status. See the security page's known limits.
- **The crowd numbers are counts of deposits, not a proof of anonymity.** 72 BNB deposits made before the withdrawal could have funded it, 29 of them the same 0.02 BNB. Those counts leave out the 47 earlier deposits that ragequits name: a ragequit exits a named note from its depositor's own address, so its deposit can't have funded anyone else. Most are paired by commitment; one exits a partly withdrawn note and is paired with its depositor's closest earlier deposit (`publiclyExitedDeposits` in `packages/core/src/exits.ts`). Notes already spent by relayed withdrawals are not subtracted, as no one can tell which they are. Someone matching amount and timing has fewer candidates than 72.
- **The payout amount on Zcash.** Blockchair shows 1427297 zats entering the shielded pool in the payout transaction; 1Click reports 1415297 delivered. The difference stays inside the shielded part, which no explorer can read.
- **The Dec 22 NEAR and Zcash records show that the transactions exist, not what is hidden inside them.** `pnpm verify` confirms the four NEAR transactions succeeded and that the Zcash payout moved 0.01040171 ZEC into the shielded pool. NearBlocks shows the intent's Zcash recipient and amount; the private account's balance between steps is not public. 1Click reports 0.01028171 ZEC delivered; the other 0.00012 ZEC is the payment's change, inside the shielded part.
- **That run skipped the pool.** It sent BNB from a one-time wallet straight into 1Click, so it proves the NEAR and Zcash legs, not the unlinking. It is the baseline in `evidence/baseline/`.
- **The Bring back transfer (ZEC → BNB) is in the pool, not withdrawn.** On Dec 23 NoirWallet paid 0.01329954 ZEC with no transparent input (`evidence/chain/browser-2026-12-23/3-hold-in.json`). It waited 6 h 54 min on NEAR's private shard, then 0.02 BNB went into the pool from a one-time address (`evidence/chain/browser-2026-12-23/6-hold-in-release.json`). No note from it has been withdrawn yet.
- **The Pocket has paid people, not the pool.** It took 0.015 ZEC from NoirWallet on Dec 23 and 62 minutes later paid three people 1.00, 2.00 and 3.00 USDT (`evidence/chain/pay-people/payouts.json`). Those payments come from the NEAR Intents contract on BNB Chain, not from a Privacy Pools note. It has not held for two hours and spent into the pool yet.
- **The largest group paid with real funds is three people.** Lists of up to 20, and the random wait before each person, are built and unit-tested but have not run with real funds. The three payments of Dec 23 landed within 8 minutes of each other, which is enough to guess that one payer made them.
- **Pay links and invoices** are built and unit-tested, but no link has been paid with real funds.
- **USDT pay-in, split withdrawals and Withdraw** are built and unit-tested, never run with real funds.
- **The chain test on a mainnet fork** (`tests/chain/fork-deposit-ragequit.cjs`) passed on Dec 24, 2026 (`evidence/runs/2026-12-24T00-55-52-277Z-chain-fork-PASS.json`): deposit and ragequit, simulated on a local fork. Three earlier runs failed and are kept: on Dec 23 1Click quoted no pair; on Dec 24 the test first looked for the button's old label, then could not see its own deposit because the ASP snapshot was newer than the fork.

## Simulated or mocked

- **Unit tests** use in-memory fakes for the chain, 1Click, the ASP and the relayer. They test Underpass's own rules (state machine, withdrawal wait, split plan, quote and intent checks, address codecs), not those services.
- **The chain test runs on a local fork** of BNB Chain mainnet (anvil). The wallet is a fresh key with fork-only BNB. 1Click, the ASP, the relayer and the proving circuits it calls are the real services.
- **Testnet cannot run transfers.** Privacy Pools has no BNB Chain testnet deployment and 1Click serves no testnet chains.

## Out of scope

- Hiding that a transfer happened, the amounts on BNB Chain, or a user's IP address from the RPC, ASP, relayer, 1Click and the site host. See the threat model in the README.
- Timing correlation on a quiet pool: the BNB pool takes in about one deposit a day, so the withdrawal can be paired with the payout by timing, at best among the deposits made in the meantime.
- Finishing a transfer while the user is away. Proofs need the ASP's latest root and the user's keys, so the last step needs the user to open the app (a push notification says when). The same goes for every timer: the hold's release, the random wait before a withdrawal and the gaps between Spend's payees all run in an open Underpass tab. A closed tab pauses them, and they carry on, late, when it is opened again.
- A stealth address (ERC-5564) for the withdrawal. The exit goes to an address the user names, or to a fresh one-time address Underpass makes; it does not publish a stealth meta-address.
- Choosing the withdrawal's delay, or batching it with other users' withdrawals. The delay is a random 1–12 h, and the public relayer sends each withdrawal on its own.

## Not audited

- No third-party audit of Underpass's code, its state machine or its handling of keys in the browser.
- Underpass deploys no contracts. It relies on the official Privacy Pools v2 contracts (0xbow), NEAR Intents 1Click and Zcash; their audits, if any, are theirs.
- `evidence/frozen/receipts.json` was written on Dec 23, 2026, after the Dec 22 runs, not before them. `evidence/frozen/refusals.json` was written before its first run; its two amendments, made after that run, are logged inside it with the reason and the run that prompted each.
- **The private-shard hold, the Pocket and Spend** are on at underpass.linoxbt.tech, where `netlify.toml` sets `NEXT_PUBLIC_ENABLE_HOLD=true`. A local build has them off unless you set it.
