# Working on Underpass

Underpass is judged by people who give it about 90 seconds. Every change serves one test: can a stranger check the claim from public evidence without trusting us?

**One sentence:** Earn it where everyone looks. Keep it where no one can. Spend it without a trail.
**Job line:** Get paid in BNB and hold it as shielded Zcash, with no link on chain to that wallet.
**One person:** a freelancer paid in BNB who doesn't want that wallet to become their Zcash balance.

## Proof

- The README quotes only numbers from `evidence/claims.json`. The README's results table and the unverified list in docs/limits.md are generated: edit the claim, then run `pnpm readme`. Never type a number into the README by hand.
- Every claim has a value, unit, file, command, date, status and tracks. `pnpm verify` rechecks each VERIFIED claim from public data with no wallet and no key. Paste its real output into `evidence/verify.md`.
- A result that did not run is UNVERIFIED, and docs/limits.md lists it. Never invent an output.
- `evidence/runs/` is append-only: one record per run, pass or fail. Never edit or delete one.
- `evidence/frozen/` is fixed before the run, with its sha256 in claims.json. A change is logged inside the file with its reason.
- Simulated results (unit tests, the mainnet fork) are labelled as simulated.

## README order

First: the name, the sentence in bold, the job line under it, the one person, the links line, What it has done, 4 clicks for judges. Nothing else: no architecture, contract tables, setup, file paths or "has not run" sentences.

Then: For the judges (one row per published criterion, with its exact name and weight, and a function name that exists in the file named), how it works, threat model, sponsor primitives, contracts, run it yourself, license.

## Words on the site and in the app

- App labels name the thing and stop: Keep, Spend, Pay, Address, Amount, Wait. No qualifier on a label ("Address", not "Shielded address").
- Every page, card and choice in the app has one short sentence under its name, ten words or so (`LINES` in `apps/web/src/components/app/about.tsx`). Longer explanations stay behind the small "i" button beside the name, one or two plain sentences each.
- The landing page has one or two plain sentences per section and card, no more. Every number in them is read from evidence.
- No sentence claims more than docs/limits.md allows: say what the chain does not show, not that nothing can be known.
- Numbers, explorer links and warnings about losing money or privacy stay, in as few words as possible.
- Dashboard, Activity, Withdraw and the vault appear in menus and Settings only once a wallet is connected.

## Commits

- Author and committer are `linoxbt <97504279+linoxbt@users.noreply.github.com>`. No attribution trailers, no session links. The hook in `scripts/check-repo.sh` enforces this; run `scripts/check-repo.sh install` once per clone.
- Messages are product sentences: what Underpass now does or says. Not what the builder did.
- The hook's word and name lists are the style guide for files and messages. Run `pnpm check:repo` before pushing.
- Merge to main only when the owner asks, and only by fast-forward.

## Never change

- The transfer step `gated`, and every other stored step name: users' vaults hold them.
- The vault message "Unlock Underpass on this device." in `apps/web/src/lib/vault.ts`: it derives the vault key. The Unlock button stays too.

## Privacy

- Never publish a Zcash recipient address, a key, or the owner's private data in code, evidence, screenshots or videos. The hook blocks the owner's known addresses.
- The Dec 18–22 Keep is published with consent. Call the wallets and payees in the evidence addresses: don't say who holds them or who ran a transfer, and never claim an outside user.

## Last day

Judge-facing polish only: refresh counts from a fresh `pnpm verify`, fix wording, add the video link last.
