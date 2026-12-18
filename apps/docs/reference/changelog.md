# Changelog

## December 18, 2026

- **Waiting bridges no longer stop on a read error.** Public BNB nodes now keep only a few hours of logs, which broke the pool's history scan ("Event log fetch failed: Request exceeds defined limit"). Underpass now starts from the ASP's copy of the pool's trees and reads only recent blocks. Read errors while waiting are retried every 2 minutes, and transfers that stopped for this reason resume on their own.
- **Ready notifications.** Close the tab while a bridge waits; your phone or computer tells you when it's ready to finish. The service sends every device the same public pool data and never learns which deposit is yours.
- **Activity beside the bridge.** The Bridge page shows your transfers and their stages in a panel next to the card.
- **The Zcash wallet stays connected** after a reload.
- **Progress on the Bridge page.** After you press Bridge, the same card shows the stages and any action the transfer needs.
- **Stuck deposits move on.** A deposit whose receipt the RPC can't read is confirmed from the ASP's deposit list.
- **Sent deposits are found.** If the page never heard back from your wallet, Underpass looks for the deposit on chain.
- **RPC retries.** Requests retry and fall back to a second endpoint.
- **Gas reserve from the live price.** The Bridge page no longer keeps back a fixed 0.003 BNB.
- **Audit fixes.** Recovery paths for stranded funds, deadlines on swaps, safer resumes, accessibility and security headers.
- **Private exits** are safe to retry and stay unlinked.
- **Bridge in** is safe to reload mid-payment.
- **Privacy receipt** shows only what actually happened.

## December 17, 2026

- First release: bridge out (BNB to shielded ZEC) and bridge in (ZEC to BNB in the pool) on BNB Chain mainnet.
- Anonymity gate set to 24 hours and 5 later deposits.
