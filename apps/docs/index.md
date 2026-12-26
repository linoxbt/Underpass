---
layout: home
title: Underpass Docs
titleTemplate: false

hero:
  name: Underpass Docs
  text: "Earn it where everyone looks.<br>Keep it where no one can.<br>Spend it without a trail."
  tagline: Get paid in BNB and hold it as shielded Zcash, with no link on chain to that wallet. Everything you need to keep it, spend it, and see exactly what stays private.
  image:
    src: /logo.svg
    alt: Underpass
  actions:
    - theme: brand
      text: Quickstart
      link: /quickstart
    - theme: alt
      text: How it works
      link: /how-it-works
    - theme: alt
      text: Launch app
      link: https://underpass.linoxbt.tech/app/keep

features:
  - title: Keep in Zcash, BNB → shielded ZEC
    details: Deposit BNB into Privacy Pools and receive ZEC at a shielded Zcash address, with no on-chain link between the two wallets.
    link: /guides/keep
    linkText: Keep in Zcash
  - title: Bring back, shielded ZEC → BNB
    details: Pay from NoirWallet's shielded balance and receive a private BNB note in the pool, ready to exit to any address.
    link: /guides/bring-back
    linkText: Bring back
  - title: Understand the wait
    details: Why a transfer takes days, not minutes. The ASP review, the anonymity wait, and how to estimate when yours finishes.
    link: /privacy/anonymity-wait
    linkText: Timings
---

## Use cases

<div class="cards">
  <a class="card" href="/docs/guides/keep">
    <span class="card-kicker violet">BNB Chain → Zcash</span>
    <strong>Move savings into shielded ZEC</strong>
    <span class="card-body">Fund a private Zcash wallet from a public BNB wallet without tying the two together.</span>
  </a>
  <a class="card" href="/docs/guides/bring-back">
    <span class="card-kicker">Zcash → BNB Chain</span>
    <strong>Spend shielded ZEC on BNB Chain</strong>
    <span class="card-body">Turn shielded ZEC into BNB that lands at a fresh address, not one linked to your Zcash wallet.</span>
  </a>
  <a class="card" href="/docs/guides/withdraw">
    <span class="card-kicker ember">Pool → any address</span>
    <strong>Exit the pool privately</strong>
    <span class="card-body">Withdraw a pool note through a relayer to an address that has never touched your wallet.</span>
  </a>
  <a class="card" href="/docs/privacy/model">
    <span class="card-kicker violet">Privacy model</span>
    <strong>Know what is public</strong>
    <span class="card-body">A plain table of what stays hidden, what is public, and what each service can see.</span>
  </a>
</div>

## Workflows

| Learn                                         | Use                                     | Fix                                        |
| --------------------------------------------- | --------------------------------------- | ------------------------------------------ |
| [Introduction](/introduction)                 | [Connect your wallets](/guides/wallets) | [Troubleshooting](/guides/troubleshooting) |
| [How Underpass works](/how-it-works)          | [Keep in Zcash](/guides/keep)           | [Backups and recovery](/guides/recovery)   |
| [ASP review](/privacy/asp-review)             | [Track a transfer](/guides/tracking)    | [FAQ](/guides/faq)                         |
| [The anonymity wait](/privacy/anonymity-wait) | [Fees, minimums and gas](/guides/fees)  | [Transfer stages](/reference/stages)       |

## Common questions

<div class="cards">
  <a class="card" href="/docs/privacy/asp-review">
    <strong>Does ASP review really take 7 days?</strong>
    <span class="card-body">Usually under an hour. Seven days is the upper limit.</span>
  </a>
  <a class="card" href="/docs/privacy/anonymity-wait">
    <strong>When will my transfer finish?</strong>
    <span class="card-body">At least 6 hours and one more deposit by someone else. Full waits for 5 and 24 hours.</span>
  </a>
  <a class="card" href="/docs/guides/fees">
    <strong>Why is the minimum 0.02 BNB?</strong>
    <span class="card-body">The pool contract enforces it on-chain. Underpass can't lower it.</span>
  </a>
  <a class="card" href="/docs/guides/troubleshooting">
    <strong>My transfer looks stuck</strong>
    <span class="card-body">What each status means and what to do about it.</span>
  </a>
</div>

## What's new

| Date         | Area   | Change                                                                                      |
| ------------ | ------ | ------------------------------------------------------------------------------------------- |
| Dec 18, 2026 | App    | The Keep page shows your transfers and their stages beside the Keep card.                   |
| Dec 18, 2026 | Wallet | The Zcash wallet stays connected when you refresh the page.                                 |
| Dec 18, 2026 | Keep   | A deposit no longer sits at "Depositing" when the RPC can't read its receipt.               |
| Dec 18, 2026 | Keep   | The gas reserve follows the live gas price, so 0.021 BNB is enough for a 0.02 BNB transfer. |

See the full [changelog](/reference/changelog).
