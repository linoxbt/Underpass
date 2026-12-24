# Privacy model

<p class="lead">What Underpass hides, what it can't hide, and what each service involved can see.</p>

## The goal

**Nobody can tell which BNB wallet funds which Zcash wallet.** Underpass does not try to hide that you used a transfer.

## Hidden and public

| Hidden                                            | Public                                                                    |
| ------------------------------------------------- | ------------------------------------------------------------------------- |
| Which BNB wallet funds which Zcash wallet         | That your wallet deposited into Privacy Pools, and how much               |
| Your Zcash balance and history                    | The relayer's withdrawal and the one-time address it pays                 |
| The swap's details on NEAR (confidential intents) | The one-time address's payment to 1Click, and 1Click's payout transaction |
| Which wallet owns a Bring back note               | Amounts on BNB Chain                                                      |
| Your recipient Zcash address                      | Your IP address, to the services your browser contacts                    |

## How the link is broken

1. **The pool.** Your deposit joins every other deposit in the Privacy Pools pool. A withdrawal proves it spends _an_ approved deposit without saying which. The proof is a zero-knowledge proof made in your browser.
2. **The relayer.** The withdrawal is submitted by 0xbow's relayer, which pays the gas. Your wallet never signs or funds anything after the deposit.
3. **One-time addresses.** Each transfer gets a fresh BNB address, made in your browser and used once.
4. **Confidential intents.** 1Click runs the swap with `confidentiality: "advanced"`, so the private account's balance is not published on NEAR. The swap itself is not secret: 1Click's public status page, asked about a swap's deposit address, returns its recipient and refund address, and NearBlocks shows the recipient inside the intent.
5. **Shielded Zcash.** ZEC is paid only to shielded receivers, so the payout's amount and recipient are encrypted on Zcash itself. What that address holds and pays later stays private, but which address a swap paid is public through 1Click (step 4).
6. **The anonymity wait.** Underpass waits until your deposit has company before withdrawing. See [The anonymity wait](/privacy/anonymity-wait).

## What each service sees

Beyond what is public on-chain:

| Service                     | Sees                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **1Click (NEAR Intents)**   | Which one-time BNB address paid which Zcash address (Keep in Zcash), or which Zcash payment funded which one-time address (Bring back). Its status page shows the same to anyone who has the deposit address, with no key. Not your BNB wallet or your IP address: your requests reach it through the Underpass relay.                                                                                                                                                                                                                                                                                                                 |
| **0xbow relayer**           | The withdrawal's recipient (a one-time address or your exit address) and your IP address. 0xbow also runs the ASP, which your browser asks about your deposit from the same IP, so 0xbow can match the two by IP and timing. Withdraw from another network to stop that.                                                                                                                                                                                                                                                                                                                                                               |
| **0xbow ASP**               | Deposits, which are public anyway, and the IP that checks a deposit's approval. It reviews them.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| **BNB Chain RPCs**          | Your IP address and which addresses your browser asks about.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| **Netlify (site host)**     | Your IP address and which pages you load.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| **Underpass relays**        | Every 1Click quote and status check, and every USDT exit quote, passes through small Underpass functions on Netlify. They add the partner key only to quotes that open a deposit address; estimates go to 1Click without it. They see your IP address next to the addresses in each request (your Zcash address, the one-time address, the 1Click deposit address), and Netlify's request logs keep the IP, time and path for a while. The dry quote you see while typing carries your exact amount, so whoever reads those logs can match it to your deposit a minute later, and then to your Zcash address. They store nothing else. |
| **Underpass notifications** | Only if you turn on [ready notifications](/guides/notifications): that a device subscribed and renewed about daily, the IP address of each request, and the week of the first and latest. Renewals run on their own schedule, not with your transfers. Never which deposit is yours.                                                                                                                                                                                                                                                                                                                                                   |

::: tip Hide your IP address too
Your browser talks to the RPCs, the ASP and the relayer directly, and to 1Click through the Underpass relay. If your IP address matters, use a VPN or Tor.
:::

## Two RPCs, kept apart

Underpass sends your own wallet's traffic and the one-time addresses' traffic to different BNB Chain RPC providers by default, so one provider doesn't see both sides of a transfer from the same browser. One-time traffic never falls back to your wallet's RPC.

## Residual risks

- **A quiet pool.** If few people deposit, timing and amounts can narrow down which deposit a withdrawal spends. The wait reduces this but can't remove it. See [Timing and amounts](/privacy/timing-and-amounts).
- **The withdrawal pairs with the swap by timing.** The relayer withdrawal and 1Click's payout happen minutes apart. Neither names you; the pool is what breaks the link to your wallet.
- **Ragequit is public.** A rejected deposit leaves the pool back to the wallet that made it.
- **Your browser holds the keys.** Malware in your browser could read them while the vault is unlocked.
