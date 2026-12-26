# Ready notifications

<p class="lead">A transfer spends most of its time waiting for the pool. Turn on notifications and you can close Underpass: your phone or computer tells you when the transfer is ready to finish.</p>

## Turn them on

1. Start a transfer. While it waits for ASP review or the anonymity wait, the Keep page shows **Notify me**.
2. Press it and allow notifications when your browser asks.

You can also switch them on or off in **Settings → Notifications**. Each device is set up on its own.

::: tip iPhone and iPad
Safari only delivers notifications to a site on the Home Screen. Tap **Share → Add to Home Screen**, open Underpass from the new icon, and turn notifications on there.
:::

## What you'll get

| Notification                       | When                                                                                                           |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| A transfer is waiting for the pool | Quietly, when the pool changes or every few hours. It shows progress.                                          |
| Your transfer is ready to finish   | When the transfer's own wait is over: 1 later deposit on Standard, 5 on Full, each at least as large as yours. |
| Your transfer may be ready         | The same, for a deposit the ASP hadn't approved when you last looked.                                          |
| Ready for a Withdraw               | When a Bring back note has waited the same way.                                                                |

The ready notification rings again every 6 hours while the transfer is still waiting for you.

The service sends every later deposit, because it doesn't know which are yours. Your device does: it keeps a count of your own later deposits next to each watch and takes that many off, so it may say ready a little later than the app would, never earlier. A deposit the ASP hasn't listed yet can still be counted once, so the app checks the wait again when you open it and keeps waiting if the crowd is short.

## Finishing the transfer

Tap the notification. Underpass opens on that transfer.

1. Unlock with your wallet.
2. Keep the tab open for a few minutes. Underpass gets a quote, the relayer withdraws, and 1Click swaps to ZEC.

Finishing needs your vault, so it can't happen without you. That's deliberate: Privacy Pools only accepts a withdrawal proof built against the latest ASP list, so the proof can't be made in advance, and handing the keys to a server would let that server take the funds and see which deposit became which payout.

## What the notification service sees

Underpass runs one small service for this, on Netlify.

- **It knows:** that a device asked for notifications, the push address its browser gave (from Google, Mozilla, Apple or Microsoft), the time and IP address of each request, and the week the device first subscribed and last renewed. It stores weeks, not exact times.
- **It doesn't know:** which deposit, transfer, wallet or Zcash address is yours. Every device receives the same message: the times and rounded sizes of recent public BNB deposits into the pool. Your device checks them against its own list and decides what to show.

Your device's list holds only each transfer's id, its kind, the hour after its deposit, the deposit's size rounded up to two figures (0.1234 BNB is kept as 0.13), and how many of your own deposits came after it. It stays on the device, outside the vault, because the browser needs it while the vault is locked. Deposit times and amounts are public, so someone who gets into the device could still narrow the hour and size down to a few deposits. Each rounding makes the device later, never earlier; the app checks the exact wait before it moves anything. Each watch is removed once its transfer moves past the wait, and turning notifications off removes them all.

The subscription doesn't start and stop with each transfer: that would show the service when your deposits and withdrawals happen. While notifications are on, the app renews it about once a day (20 to 28 hours apart, at random) whenever it is open, whether anything is waiting or not and whether the vault is unlocked or not. A subscription that isn't renewed for 30 days is dropped. Once nothing is waiting, the device also lets it lapse after a random 2 to 5 days, with quiet notifications until then; the next visit with notifications on subscribes again. Turning notifications off removes the subscription and the list at once.

Only the browser that subscribed can remove or replace its subscription: the service checks the subscription's keys, which only that browser holds.

::: warning Timing
Subscribing just after your deposit, from the same IP address, hints that you made one of the deposits around then. If that matters, turn notifications on before you start a transfer or later in the wait, or use a VPN.
:::
