# HackQuest submission

Due **Jan 15, 2027, 23:59 UTC**. The form's field-by-field text, images and deployment entries are in [../hackquest/project-form.md](../hackquest/project-form.md). This page is the case for each track, one line per judging criterion: the claim and where to check it.

Underpass enters three tracks: **NEAR Intents (Confidential Intents, confidential payments)**, **Zcash × NoirWallet (Shielded Labs)** and **Privacy Pools v2 (0xbow)**. No other.

## The four fields

| Field      | Value                                |
| ---------- | ------------------------------------ |
| Live app   | https://underpass.linoxbt.tech       |
| Code       | https://github.com/linoxbt/Underpass |
| Demo video | _not published yet_                  |
| X post     | _not published yet_                  |

**One sentence.** Move money between BNB Chain and your own shielded Zcash without linking the two wallets.

**One person.** A freelancer paid in BNB who doesn't want that wallet to become their Zcash balance.

## NEAR Intents · Confidential payments

- **Originality.** The Dec 18–22 bridge out swapped through 1Click with `confidentiality: "advanced"`, read back from 1Click's own status. Claim `bridge_out_confidential`. https://nearblocks.io/txns/4z4GYA4atQsViNv1EFwurmZcyWcNgHFSwQkMngGBY3eF
- **Real-world use and target user.** The one person above. A public intent on NEAR would print the swap's BNB side next to its ZEC side, the link Privacy Pools just broke. The Dec 22 run also held ZEC on the private shard and paid it out by a release the one-time key signed. Claim `hold_run_delivered`. https://blockchair.com/zcash/transaction/808acd4ee0998d45bc4f22b2ce281936e67c3cfae55c27e0a2056e0546e06d68
- **Production readiness.** Hourly status runs against mainnet, outages kept. Claim `near_status_runs`. https://underpass.linoxbt.tech/app/status
- **Finding for the sponsor.** 1Click's quote signature does not cover the confidentiality field; Underpass checks the echo itself. Claim `signature_only`. https://github.com/linoxbt/Underpass/blob/main/evidence/sponsor-pr.md

## Zcash × NoirWallet · Shielded Labs

- **Functionality.** 0.01415297 ZEC delivered into the shielded pool on Dec 22, from 0.02 BNB. Claim `bridge_out_delivered`. https://blockchair.com/zcash/transaction/53ee577edf2fa915d4fbfb41775ada67549f0770a33c9f0792bf65638d8ac644
- **Practical ZEC adoption.** The payout names no recipient on chain: Underpass decodes the unified address (ZIP 316) and drops transparent receivers before quoting. https://underpass.linoxbt.tech/app/trace
- **Value to BNB Chain.** A private route between BNB Chain and the shielded pool that runs on existing mainnet contracts. The bridge joined a pool of 111 BNB deposits. Claim `bridge_out_crowd_at_deposit`. https://bscscan.com/tx/0x1ecccc99425616b85eb2e58d30971480466c515eb0c6eb7bd4938541943c4167
- **UX and adoption potential.** Any Zcash wallet can pay a bridge in by QR; NoirWallet pays it in one step. Not shown yet: bridge in (ZEC → BNB) has not run with real funds. It is built and unit-tested, and the README lists it under Limits.

## Privacy Pools v2 · 0xbow

- **Real-world usefulness (30%).** None of the 4 addresses that carried the bridge out is the depositing wallet. Claim `bridge_out_unlinked`. https://bscscan.com/tx/0x7d933903f458d7a06fa86aa49fec210bf98fa5b884f6b99eeeadf06ff24120f7
- **Use of v2 features (25%).** Deposit, ASP-approved relayed withdrawal with a Groth16 proof, and ragequit, all through the v2 SDK. 7 deposits came in between deposit and withdrawal. Claim `bridge_out_deposits_between`.
- **User experience (20%).** One page, resumed across reloads, with a notification when the bridge is ready. https://underpass.linoxbt.tech/app/bridge
- **Privacy design (15%).** 119 deposits could have funded the withdrawal; 40 were the same size. A direct swap without the pool traces to 1 wallet. Claims `bridge_out_candidates`, `bridge_out_same_size`, `baseline_sender_candidates`. https://github.com/linoxbt/Underpass/blob/main/evidence/baseline/observer.md
- **Technical execution (10%).** `pnpm verify` rechecks every claim from public data with no wallet. https://github.com/linoxbt/Underpass/blob/main/evidence/verify.md

## Before submitting

- [x] The repository is public.
- [ ] Set the GitHub description (Settings → About) to the one sentence, and the website to https://underpass.linoxbt.tech.
- [ ] Upload the demo video (shot list in [video.md](video.md)) and paste its link above and in the README.
- [ ] Post on X ([x-post.md](x-post.md)) and paste its link above.
- [ ] Rerun `pnpm verify` and paste its output into `evidence/verify.md`.
