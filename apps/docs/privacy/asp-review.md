# ASP review

<p class="lead">Every deposit into Privacy Pools is reviewed before it can be withdrawn privately. Review is usually done within an hour and can take up to 7 days.</p>

## What the ASP is

The Association Set Provider (ASP) is a service run by 0xbow, the team behind Privacy Pools. It checks each deposit against its compliance rules and publishes the approved ones as an _association set_: a Merkle root posted on-chain to the ASP registry contract.

A private withdrawal must prove that it spends a deposit in that approved set. So an approved deposit can leave privately, and a deposit that is not approved can't.

## How long it takes

| Case                         | Time                 |
| ---------------------------- | -------------------- |
| Most deposits                | Within about an hour |
| A deposit flagged for review | Longer, up to 7 days |

Privacy Pools' documentation says: _"Approval is often complete within an hour, though it can take up to 7 days."_ The timeline in Underpass shows "Up to 7 days" under this stage as the upper limit, not the expected time.

## Can it be faster?

No. Neither Underpass nor you can speed it up:

- 0xbow runs the review, not Underpass.
- The pool contract checks every private withdrawal against the latest approved root. A note that isn't in it can't be withdrawn privately, whatever an app does.
- There is no fee, priority or setting that changes it.

In practice the review rarely decides how long a transfer takes. It runs at the same time as the [anonymity wait](/privacy/anonymity-wait), which needs at least 24 hours.

## How Underpass follows the review

While a transfer is in _Waiting for ASP review_, Underpass syncs your pool account every minute (while a tab is open). The sync reads the published approved set, so it doesn't ask the ASP anything about your account. When your note appears as approved, the transfer moves to _Waiting for more deposits_.

## If a deposit is rejected

A rejection is final. The transfer shows **Rejected by the ASP**, and the way out is **Ragequit**:

- A ragequit withdraws the deposit back to the address that made it. For a Keep in Zcash transfer, that is your wallet. For a Bring back transfer, the one-time address, from which you can **Recover BNB** to an address you choose.
- It is public: it links the deposit and the withdrawal.
- It needs the deposit's secret, which Underpass saved in your vault before the deposit was sent.
