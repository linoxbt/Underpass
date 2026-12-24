# Transfer stages

<p class="lead">Every transfer is a state machine. These are its stages, in the words the app uses.</p>

## Keep in Zcash

| Stage                            | Meaning                                                           |
| -------------------------------- | ----------------------------------------------------------------- |
| Not started                      | A draft. The deposit was prepared but may not have been sent.     |
| Depositing into the pool         | The deposit is sent and being confirmed.                          |
| Waiting for ASP review           | The ASP hasn't approved the deposit yet.                          |
| Waiting for more deposits        | Approved. Waiting for 24 hours and 5 later deposits.              |
| Getting a swap quote             | A one-time address is made and 1Click quotes the swap.            |
| Relayer withdrawing              | The relayer is withdrawing the note to the one-time address.      |
| Swapping through NEAR Intents    | 1Click is swapping BNB for ZEC.                                   |
| Held on the private shard        | Optional delay: ZEC is held in a confidential account on NEAR.    |
| Releasing from the private shard | Optional delay: the held ZEC is being paid to your address.       |
| Delivered                        | The ZEC is at your shielded address.                              |
| Sending in parts                 | Split payout: the parts leave the pool one by one.                |
| Sent in parts                    | Split payout: every part has left; each part tracks its own.      |
| Relayer withdrawing              | You stopped the transfer: the BNB is going to a wallet you named. |
| Withdrawn                        | You stopped the transfer: the BNB is at the wallet you named.     |

## Bring back

| Stage                            | Meaning                                                        |
| -------------------------------- | -------------------------------------------------------------- |
| Not started                      | A quote exists but nothing was paid.                           |
| Waiting for your ZEC             | Waiting for your NoirWallet payment to reach 1Click.           |
| Swapping through NEAR Intents    | 1Click is swapping ZEC for BNB.                                |
| Held on the private shard        | Optional delay: your ZEC waits in a confidential NEAR account. |
| Releasing from the private shard | Optional delay: the held ZEC is being swapped to BNB.          |
| BNB received                     | The BNB is on the one-time address.                            |
| Depositing into the pool         | The one-time address is depositing into the pool.              |
| Waiting for ASP review           | The ASP hasn't approved the deposit yet.                       |
| In the pool                      | The note is ready for a Withdraw.                              |
| Relayer withdrawing              | A Withdraw is with the relayer.                                |
| Withdrawn                        | The exit landed at your chosen address.                        |

## Side paths

| Stage                               | Meaning                                                             |
| ----------------------------------- | ------------------------------------------------------------------- |
| Rejected by the ASP                 | The deposit was declined. Ragequit is the way out.                  |
| Exiting the pool                    | A ragequit is in progress.                                          |
| Exited the pool                     | The ragequit finished; the BNB is back where the deposit came from. |
| Refunded                            | 1Click refunded the swap.                                           |
| Recovered from the one-time address | BNB on a one-time address was sent to an address you chose.         |
| Needs attention                     | A step failed. The transfer page says why and offers **Try again**. |

## Saved and resumable

Every stage change is written to your encrypted vault before the next action. A reload or crash resumes from the last saved stage. Transactions from one-time keys are signed and saved before they are sent, so a resume re-sends the same transaction rather than signing a new one.
