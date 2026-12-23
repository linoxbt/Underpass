# Track a transfer

<p class="lead">Every transfer shows its stages in the app, on the Bridge page and on its own page. Here is where to look and what each part means.</p>

## On the Bridge page

After you start a bridge, the bridge card turns into a progress card for that transfer:

- The **title** shows the amounts, for example _0.02 BNB → ZEC_, with a badge for the current stage.
- The **timeline** lists every stage. Finished stages are ticked, the current one is highlighted with a live status line underneath, and the ones still to come are dimmed.
- Any **action** the transfer needs from you appears below the timeline, such as **Send ZEC** for a Bring back transfer.
- **Details →** opens the transfer's own page. **New transfer** takes you back to an empty bridge card.

The page address keeps the transfer (`/app/bridge?t=…`), so a refresh stays on it.

## The Activity panel

Beside the bridge card (below it on a phone), the **Activity** panel lists the transfers in this browser:

- Unfinished transfers first, then your last four finished ones.
- Each shows its amount, a stage badge, a bar filled up to the current stage, and the latest status.
- Click one to show its stages in the bridge card. **All →** opens the full Activity page.

You need to unlock to see your transfers, because they are stored encrypted.

## The transfer page

The transfer page has everything about one transfer:

- **Timeline** and actions, as on the Bridge page.
- **Privacy receipt**: each public event the transfer has left and what an observer could pair it with. See [The privacy receipt](/privacy/receipt).
- **On-chain proof** (closed until you choose **Show**): every step with its explorer link, and **Copy as table**, which asks you to confirm because it links your deposit to your payout. See [Verify a transfer](/guides/verify).
- **Details**: the quote, the Zcash recipient, the relayer fee and when the transfer started.

## Status lines you may see

| Status line                                       | Meaning                                                                                |
| ------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Deposit pending on BNB Chain                      | The deposit is sent and not mined yet.                                                 |
| Can't reach BNB Chain right now. Retrying         | The RPC didn't answer. Underpass retries and also checks the ASP's records.            |
| Looking for the deposit on-chain                  | Your wallet may have sent the deposit without telling the page. Underpass is checking. |
| Waiting for ASP review                            | Normal. Often hours; can take up to 7 days.                                            |
| 2 of 5 later deposits, 19 h left of the 24 h wait | The anonymity wait's progress, checked every 5 minutes.                                |
| Another Underpass tab is working on this transfer | Another tab holds the transfer. This tab waits instead of acting twice.                |

## It only moves while a tab is open

Your keys stay in your browser, so nothing advances while every Underpass tab is closed. When you open the app again and unlock, each transfer picks up from where it stopped. Turn on [ready notifications](/guides/notifications) to be told when a waiting bridge can finish.
