# Changelog

## December 26, 2026

- **Withdraw no longer fails when a BNB node is a block behind.** It stopped with "No connection. Try again." and sent nothing; no money was at risk. Underpass now asks again until the node catches up, usually within a second. The same error could stop a Keep just before its payout.
- **A Keep or Split you withdraw after a reload shows Sign.** Its **Withdraw BNB** button used to stay off without saying why. Both faults were found by withdrawing real funds.
- **Spend is one screen and one press.** Add addresses, or **Paste list**, and press **Pay**. There is no BNB wallet to connect and nothing to unlock. A list holds up to 30 people.
- **Fast pays everyone at the same moment.** From a filled Pocket the payments start when you press, with no Zcash block to wait for. **Private** keeps a random 5 to 30 minutes between people. See [Pay people](/guides/pay-people).
- **The Pocket sits on Spend.** Add ZEC to it with one approval; Spend uses it by itself when it holds enough.
- **You choose how many deposits Keep waits for,** from 1 to 10, and can change it while a transfer waits. It starts at 1: replayed over the last 30 days, a 0.02 BNB deposit left after about 20 hours, against 5.7 days with 5. More deposits make a larger crowd. Bring back and Withdraw have the same choice. A transfer already waiting keeps its rule until you change it.
- **Trace compares waits.** The timing panel shows waiting for 1 and for 5 deposits side by side, from the pool's own deposits.

## December 25, 2026

- **Your BNB wallet connects through Dynamic,** in place of Reown's WalletConnect. The list shows the wallets in your browser, and on a phone it opens Underpass inside your wallet. Connect once more after this change; your vault and transfers open as before, with the same signatures. The QR codes for phone wallets, which had stopped working, are gone. Dynamic is contacted only when you open the list, and isn't sent your address.
- **Spend, Pocket and Hold take payments again.** From December 24 the relay refused the quote they open with, so none of the three could start a payment; no money was at risk. A funded test found it. The live-site check now asks for that quote on every deploy.
- **The Zcash wallet box closes once NoirWallet connects,** instead of sometimes staying open with an error.
- **A swap's status says less.** Underpass's relay passes on only a swap's state, amount, payout transaction and confidentiality. It no longer repeats the recipient or refund address 1Click sends with them.
- **`pnpm verify` needs nothing from 1Click.** 1Click stopped showing confidential swaps to callers without a partner key. Every check now reads BNB Chain, Zcash, NEAR, the ASP or a file in the repository, and results that rest on 1Click's word say so.
- **One wait on Keep.** The page shows the wait for the amount you type, and nowhere a second one.
- **A dashboard of your own.** Connect a wallet and [Dashboard](https://underpass.linoxbt.tech/app/dashboard) joins the menu: what is in your wallet, on its way, in the pool and kept, the transfers that need you first, and the pool's deposits by day.
- **One word for each thing.** Keep, Spend, Trace, Address, Amount, Pay. The site and the app name what a thing is and leave the explaining to these docs. Every number and explorer link is still there.

## December 24, 2026

- **Earn, Keep, Spend, shown with real receipts.** The landing page's three steps are now a real mainnet run: the public BNB wallet, the 0.02 BNB that left it for the pool, the shielded ZEC that arrived, and the three USDT payments of Dec 23. Every number and link comes from the evidence folder. "How it works" shows the way to Zcash, with bringing it back as a note under it.
- **Keep goes one way.** The arrow between Keep's panels no longer flips the direction. _Bring it back_ under the card does. The details read in plain words: "34 others this size", "about 5 days · the wait hides you", **Split into parts** and **Hold 2–12 h first**.
- **Spend shows what you kept.** Your shielded ZEC sits at the top of Spend, before who you are paying.
- **Find who paid.** A new page, [underpass.linoxbt.tech/replay](https://underpass.linoxbt.tech/replay), replays a real payment to three people and lets anyone look for the payer in the public records. It needs no wallet.
- **Pay up to 20 people, spread out.** Paste a whole list of addresses and amounts. A random 5 to 30 minutes passes before each person, so a payroll is harder to tie together. **All at once** and **Pay the rest now** skip the waits. See [Pay people](/guides/pay-people).
- **See what you hide among.** Keep shows how many open deposits are the same size as yours and warns when an amount is rare. The default is now 0.02 BNB, the most common size.
- **Ready notifications know the amount.** Your device checks that later deposits are big enough before it says a transfer is ready.
- **WalletConnect loads only when you connect.** Opening Underpass no longer contacts WalletConnect's servers. They are reached once you open WalletConnect in the wallet list, or if it was the last wallet you used.
- **What 1Click ran, not only what we asked for.** A transfer's receipt shows the confidentiality 1Click's own status reports for the swap.
- **Replay a real transfer.** Trace plays the Dec 18–22 Keep in Zcash transfer step by step from its public records, with every other deposit that entered the pool while it waited, and marks the 24 hours and the fifth later deposit. No wallet needed.
- **What a quick withdrawal gives away.** A panel on Trace measures every BNB deposit of the last 90 days from the ASP's snapshot: withdrawn 35 minutes later, more than half would have had no other deposit in between; withdrawn after Underpass's wait, none. It also shows what the wait costs: a median of about 3 days.
- **The mainnet-fork test passes.** Deposit and ragequit on a local fork of BNB Chain mainnet, driven through the live site. The failed runs before it are kept.
- **A held Bring back, released.** The 0.01329954 ZEC paid from NoirWallet on Dec 23 waited 6 h 54 min on NEAR's private shard, then the live app deposited 0.02 BNB into Privacy Pools v2 from a one-time address, with only the tab left open. It is number 28 on Trace.
- **The crowd counts only deposits that can still hide you.** A deposit whose owner ragequit is public: everyone knows where it went. The wait, the Pool page and Trace now leave those out. The Dec 22 withdrawal could have been paid for by 72 earlier deposits, 29 of them exactly 0.02 BNB; the 47 that ragequits name are left out.
- **The wait depends on your amount.** A new deposit only counts toward your wait if it is at least as large as yours, so Keep now shows the wait and the crowd for the amount you type. The default is 0.02 BNB, the most common size. The Pool page has a By amount table.
- **What the confidentiality level covers.** 1Click's quote signature doesn't cover it; the security page says what that means.
- **No "bridge" in the docs.** The guides and reference pages say Keep in Zcash, Bring back and transfer. Old links still work.

## December 23, 2026

- **No more "bridge".** Keep lives at `/app/keep`, and old `/app/bridge` links still open it with their transfer. The title, landing page, notifications and receipts say Keep, Spend, Bring back and Withdraw.
- **Each transaction checks itself.** A transaction's page lists its amounts, addresses and block, says what anyone can see and what no one can, and reads the transaction live from BNB Chain, Blockchair or NEAR in your own browser.
- **Every transaction on Trace.** Trace lists all 27 public transactions behind Underpass's results, numbered and grouped by run. Each hash opens its explorer; each number opens a page that says what the transaction is and what it shows.
- **Plainer names.** The menu is now Keep, Spend, Activity, Check the trail and Settings. Bridge to Zcash is **Keep in Zcash**, Bridge to BNB Chain is **Bring back to BNB Chain**, Bridge and pay is **Spend**, Withdraw is **Withdraw**, a pool note is a **private balance**, the ASP review is the **pool check**, and a pay link is an **invoice**. Links and saved transfers are unchanged.
- **Every option on the card.** Keep shows Split and the Full or Fast privacy choice; Bring back shows Pocket, Invoice and the 2–12 h delay. There is no Advanced section to open first.
- **A reload keeps you in.** The two unlock signatures are kept for the tab, so reloading doesn't ask again; closing the tab, **Lock** or another wallet clears them. NoirWallet stays connected across reloads: a slow or locked extension is retried instead of forgotten, and only **Disconnect** forgets it.
- **Backups bring a transfer up to date.** Restoring a backup made on another device replaces this device's copy of a transfer when the backup's copy moved further. An older backup never rolls one back.
- **Pay is now Bridge and pay.** The page that pays people and invoices on BNB Chain from shielded ZEC is a bridge, so its name says so. Its address, /app/send, is unchanged.
- **Keep ZEC in a Pocket.** On Bridge, From Zcash, choose **Pocket** to keep the ZEC on NEAR's private shard, then spend it a part at a time: into the Privacy Pool as a new note, to someone on BNB Chain in BNB or USDT, or back to Zcash. See [Keep ZEC in a Pocket](/guides/pocket).
- **Pay has its own page.** Pay people and pay invoices from **Pay** in the menu. The Pocket is a choice on Bridge, as it moves your own money.
- **Pay invoices.** Pay people takes a freelancer's pay link in place of an address. One NoirWallet approval pays up to five invoices, and each lands in its owner's Privacy Pools account rather than at a wallet. A paid invoice is refused, and one paid by someone else first is skipped. See [Pay invoices](/guides/pay-people#pay-invoices).

## December 22, 2026

- **Split the payout.** A Keep in Zcash transfer can leave the pool in 2 to 5 parts of random size, at random times 30 minutes to 4 hours apart, to up to 5 shielded Zcash addresses. Each part is a partial withdrawal through the relayer with its own one-time address and swap, so no withdrawal matches the deposit. See [Split the payout](/guides/keep#split-the-payout).

## December 21, 2026

- **Split release from the private shard.** A large held payout leaves NEAR's private shard in 2 or 3 parts of random size at random times, so no single payout matches the swap that funded it. See [Split release](/privacy/timing-and-amounts#the-optional-delay).
- **Live checks of the confidential path.** Every hour, Underpass asks 1Click for signed `advanced` quotes into and out of a private account, reads the private shard's nonce salt from `intents.near`, and signs in to a new private account. Results and two weeks of history are on the [status section](https://underpass.linoxbt.tech/app/trace#status) of the Trace page and at `/api/near/health`. See [NEAR Intents and confidentiality](/reference/near-intents).
- **A recorded mainnet run.** `pnpm evidence:near` runs the bridge-out path with real funds and writes every transaction hash to `evidence/runs/`.

## December 20, 2026 (later)

- **A random wait after the wait.** The moment a deposit's wait ends can be worked out from public data, so a withdrawal at that moment paired itself with its deposit. Each transfer now waits a random 1 to 12 hours after its wait ends, drawn when it starts. Notifications wait for the same moment. See [A random wait at the end](/privacy/anonymity-wait#a-random-wait-at-the-end).
- **Round amounts for Keep in Zcash.** Steps of 0.01 BNB, or whole dollars of USDT, since the withdrawal carries the deposit's amount. **Max** rounds down.
- **The proof is closed by default.** **On-chain proof** opens on **Show**, and **Copy as table** asks first: it links your deposit to your payout.
- **Unlock checks your wallet signs the same way.** The first unlock asks for each signature twice and compares them. Later unlocks check your pool keys against a fingerprint in your vault, so a wallet that changed can't deposit into an account it couldn't spend from.
- **"1,5" means 1.5.** Amount fields read a comma as a decimal point, as phone keyboards in many countries type it. Before, "1,5" became 15.
- **No double payment after a dropped WalletConnect session.** If NoirWallet's session ended during a payment, the app offered **Send ZEC** again although the ZEC might have gone. It now keeps checking 1Click instead.
- **The swap's rate floor holds on a re-quote.** A quote that expired before the forward is replaced only at a rate at or above your floor; below it, the BNB waits on the one-time address for a better rate or your OK.
- **Dust can't fake a withdrawal.** Only the spent note, or the full quoted amount on the one-time address, counts as the withdrawal landing.
- **A declined deposit keeps its secret.** If a wallet reports a rejection after it sent the deposit, the draft comes back when the deposit lands, and can still be ragequit.
- **A held Bring back transfer can be retried.** **Try again** gives the release a fresh set of attempts, and the one-time key is offered so you can withdraw the held ZEC yourself.
- **Clearer about what Underpass runs.** The site, docs and FAQ now say that a small relay forwards 1Click and LI.FI requests and sees your IP address, instead of calling Underpass a static site with no server.

- **Clearer waiting.** The current step shows what to expect ("Often hours; can take up to 7 days") and how long it has been there ("3 h so far"), instead of repeating its own name. _Waiting for the anonymity set_ is now _Waiting for more deposits_.
- **Privacy: Full or Fast.** The **FAST** pill became a **Privacy** choice in the summary: **Full** waits for 5 more deposits and 24 hours, **Fast** goes once the ASP approves. On Bring back it appears once you name a delivery address.
- **Your transfers, before you unlock.** A locked page says how many transfers this wallet has on this device ("1 transfer on this device · Unlock"), so a reload no longer looks like an empty account.
- **Bring back refunds go to your Orchard receiver.** 1Click could not save a confidential quote whose refund was a full unified address, so every Bring back transfer from Zcash stopped at the quote with "Error saving a quote to DB". Underpass now sends the Orchard part of your own unified address as the refund address: same wallet, still shielded, and short enough for 1Click to store.
- **A finished transfer drops its last status line.** "Waiting for the ASP to review the deposit" no longer shows under a transfer that has already exited.
- **Wait estimates.** The Bridge card shows **Ready in**: the likely wait for the anonymity wait at the pool's recent deposit rate, for BNB or ppUSDT, or "after ASP review" with **Fast**. The Pool page switches between BNB and ppUSDT.
- **Pay in USDT.** A Keep in Zcash transfer can start from 11 USDT. It enters the pool as ppUSDT, the busiest BNB Chain asset, earns Aave yield while it waits, and the relayer unwraps it to USDT with a gas top-up for the swap to ZEC. See [Pay in USDT](/guides/keep#pay-in-usdt).
- **Exit as USDT.** A Withdraw, or a one-step delivery, can pay the recipient in USDT instead of BNB. The relayer withdraws and swaps in one transaction through the Privacy Pools v2 swap contract, with a LI.FI quote fetched through Underpass's server. See [Receive USDT instead of BNB](/guides/withdraw#receive-usdt-instead-of-bnb).
- **Bring back from any Zcash wallet.** Paste a shielded refund address instead of connecting NoirWallet, then pay with a ZIP-321 QR code. See [Pay from any Zcash wallet](/guides/bring-back#pay-from-any-zcash-wallet).
- **One-step delivery.** Name a BNB address when starting a Bring back transfer and the note exits there privately on its own once the wait ends, or once the ASP approves with **Fast**. See [Deliver to an address](/guides/bring-back#deliver-to-an-address).
- **The private-shard delay works for Bring back too.** The ZEC waits 2–12 hours in a confidential NEAR account, then all of it becomes BNB on the one-time address. The ZEC payment no longer pairs with the BNB arrival. Off on the live app until a funded test, like the bridge-out delay.
- **Fast mode for Keep in Zcash.** Choose **Fast** to pay out once the ASP approves, without waiting for 5 later deposits and 24 hours. A waiting transfer can switch too. The receipt marks the smaller crowd. See [Fast mode](/guides/keep#fast-mode).
- **On-chain proof on every transfer.** The transfer page lists each step with its explorer link: BscScan, the Zcash explorer and the NEAR Intents explorer. **Copy as table** copies them as markdown. See [Verify a transfer](/guides/verify).

## December 19, 2026 (later)

- **Stop a Keep in Zcash transfer and choose where the BNB goes.** **Don't want to bridge anymore? Withdraw your BNB** returns it to the wallet you deposited from (a public ragequit) or, once the ASP approves, withdraws it privately to an address you paste. A withdrawal before the wait ends asks for your OK first. See [Stop a Keep in Zcash transfer](/guides/keep#stop-a-keep-in-zcash-transfer).

## December 19, 2026

- **The 1Click partner key left the browser.** Calls to 1Click go through `/api/1click` on this site, which adds the key server-side and forwards only the calls the app makes.
- **Tighter Content Security Policy.** The site may only connect to the hosts it uses.
- **Your own deposits don't count toward the wait.** Other bridges you made no longer pad the crowd your withdrawal hides in.
- **Wallet reads never fall back to the read RPC**, which sees the one-time addresses.
- **Swap rate floor.** A Keep in Zcash transfer waits for your OK if 1Click's rate falls more than 10% below the one you saw.
- **Take a deposit back while it waits.** Ragequit is offered during ASP review and the wait, with a confirmation.
- **Safer drafts.** A draft's deposit can't be discarded or re-sent while it may still be on its way.
- **Late ASP rejections are caught** before a withdrawal is attempted.
- **Read errors back off** (2, 4, 8, 16, then 30 minutes) instead of retrying every 2 minutes forever.
- **Lighter pages.** The landing page reads small cached pool numbers instead of the whole ASP snapshot, the pool SDK loads after the app paints, an unchanged snapshot isn't downloaded again, and the proving worker frees its memory when idle.
- **Notification hardening.** Subscriptions are checked, owned and capped; device watches are no longer filed under your wallet address.
- **Ready notifications are sent again.** The scheduled tick and the pool numbers failed to load on Netlify since launch (the functions couldn't find the shared core code); they are now bundled whole.
- **Notifications leave out your own deposits** on the device, a device re-registers once a day in case the service dropped it, and turning them on no longer leaves a stray watch behind.
- **A forward a node dropped and then mined anyway is followed,** instead of waiting forever for gas; a re-signed forward or recovery keeps the dropped one's nonce, so only one can land.
- **A swap in flight isn't swept.** After a failure with the forward already sent, recovery waits for 1Click's refund instead of ending the transfer.
- **The 1Click proxy refuses other sites' pages and app fees,** and always answers as inert JSON.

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
- **Bring back** is safe to reload mid-payment.
- **Privacy receipt** shows only what actually happened.

## December 17, 2026

- First release: Keep in Zcash (BNB to shielded ZEC) and Bring back (ZEC to BNB in the pool) on BNB Chain mainnet.
- Anonymity wait set to 24 hours and 5 later deposits.
