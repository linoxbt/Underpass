# The privacy receipt

<p class="lead">Each transfer page has a privacy receipt: a list of the public events the transfer has left so far, and what an observer could pair each one with.</p>

## What it shows

For each public event, the receipt shows:

- **What happened**, for example _Your deposit_, _Relayer withdrawal_ or _Swap payout_.
- **Pairs with**: what an observer could link it to. For example, a withdrawal _pairs with any of 9 later deposits_, and a deposit pairs with _nothing past the pool_.

Only events that have happened are listed. A transfer that is still in the pool shows just the deposit.

## When it warns you

The receipt marks steps that weakened privacy, in orange:

| Event                       | Why it is flagged                                     |
| --------------------------- | ----------------------------------------------------- |
| Ragequit                    | It is public and links the deposit to its withdrawal. |
| Exit before the gate opened | It names how small the crowd was.                     |

When nothing weakened the transfer, the receipt ends with _Nothing links your BSC and Zcash wallets._

## With the optional delay

When the [delay](/privacy/timing-and-amounts#the-optional-delay) ran, the receipt says the Zcash payout pairs with any swap in the 2 to 12 hour window, instead of one swap by timing.
