# Fees, minimums and gas

<p class="lead">What a transfer costs, where each fee goes, and why the minimum is 0.02 BNB.</p>

## Summary

| Item                      | Amount                                       | Paid to                  | When               |
| ------------------------- | -------------------------------------------- | ------------------------ | ------------------ |
| Pool minimum              | 0.02 BNB per deposit                         | Stays yours, in the pool | Deposit            |
| Deposit gas               | About 0.00003 BNB at 0.05 gwei               | BNB Chain validators     | Deposit            |
| Keystore registration gas | Small, once per wallet                       | BNB Chain validators     | First deposit only |
| Relayer fee               | 0.10% of the note, plus the withdrawal's gas | 0xbow's relayer          | Withdrawal         |
| Swap fee and spread       | Included in the 1Click quote                 | 1Click and its solvers   | Swap               |
| Slippage tolerance        | Up to 1%                                     | Protects you; not a fee  | Swap               |
| Underpass fee             | None                                         | —                        | —                  |

The ZEC amount the Keep card shows already has the relayer fee and the swap's costs taken out.

## The 0.02 BNB minimum

The Privacy Pools contract on BNB Chain sets a minimum deposit of 0.02 BNB and refuses anything smaller. The minimum is enforced on-chain, so Underpass can't lower it. Only 0xbow, who run the pool, can change it. If they do, Underpass updates its minimum to match.

## The gas reserve

The Keep page keeps a little BNB back from your balance for the deposit's gas, so you can't start a transfer you can't finish. The reserve follows the live gas price: twice a 2,000,000-gas budget, and never less than 0.0005 BNB. At today's gas price, a 0.02 BNB transfer needs about **0.0205 BNB** in your wallet. Your wallet still estimates and shows the real gas cost when you sign.

## The relayer fee

The relayer pays the gas to withdraw your note, so your wallet never appears on the withdrawal. It charges 0.10% of the amount plus that gas, taken from the note. On a 0.02 BNB note, that came to 0.000081 BNB on Dec 18, 2026.

Before relaying, Underpass checks the relayer's signed quote: it must pay the right address, fit inside the note, charge at most 3%, and still be valid. Quotes expire after about 60 seconds, so a slow proof means Underpass asks for a fresh one.

## The swap

1Click quotes the swap and its quote includes its fees. Underpass verifies every quote before moving funds: it must carry 1Click's signature and repeat exactly what was asked (assets, amount, recipient, refund address, slippage and confidentiality). If the market moves more than the slippage tolerance before the swap runs, 1Click refunds the swap instead of paying out less.

## Bring back costs

A Bring back quote asks 1Click for exactly the BNB to deposit, plus a little extra for the one-time address's deposit gas. If gas rises in the meantime, Underpass deposits slightly less rather than fail, and never less than the pool minimum.
