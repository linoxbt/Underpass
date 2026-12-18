import { ANONYMITY_GATE_DEFAULTS } from "./pool";
import type { Transfer } from "./machine";

/**
 * The privacy receipt: each public event a transfer has left so far, and what an observer
 * could pair it with. Events that haven't happened are left out, so the receipt never claims
 * more than the transfer did; the summary says plainly when a step weakened the result.
 */
export type ReceiptRow = { event: string; pairsWith: string; weak?: boolean };
export type Receipt = { rows: ReceiptRow[]; summary: string; weak: boolean };

const crowd = (n: number | undefined) =>
  n === undefined ? "the pool's other deposits" : `any of ${String(n)} later deposits`;

export function privacyReceipt(
  t: Transfer,
  minLater: number = ANONYMITY_GATE_DEFAULTS.minLaterDeposits,
): Receipt {
  const f = t.facts;
  const rows: ReceiptRow[] = [];
  const small = f.laterDepositsAtSpend !== undefined && f.laterDepositsAtSpend < minLater;

  if (t.direction === "out") {
    if (f.depositTx) rows.push({ event: "Your deposit", pairsWith: "nothing past the pool" });
    if (f.withdrawTx)
      rows.push({
        event: "Relayed withdrawal",
        pairsWith: crowd(f.laterDepositsAtSpend),
        weak: small,
      });
    if (f.forwardTx)
      rows.push({ event: "Swap deposit", pairsWith: "the withdrawal (same address)" });
    if (f.holdAccount && (f.holdAmount || f.payoutIntentHash))
      rows.push({ event: "Private hold", pairsWith: "nothing public" });
    if (f.zcashTx)
      rows.push({
        event: "ZEC payout",
        pairsWith: f.holdAccount ? "any swap in the 2–12 h window" : "the swap, by timing",
      });
  } else {
    if (f.zcashTx || (f.oneClickDepositAddress && t.step !== "funding" && t.step !== "draft"))
      rows.push({ event: "ZEC payment", pairsWith: "nothing (shielded)" });
    if (f.depositTx) {
      rows.push({ event: "BNB arrival", pairsWith: "the payment, by timing" });
      rows.push({ event: "Pool deposit", pairsWith: "the arrival (same address)" });
    }
    if (f.exitTx || f.exitedAt !== undefined)
      rows.push({ event: "Private exit", pairsWith: crowd(f.laterDepositsAtSpend), weak: small });
  }
  if (f.ragequitTx) rows.push({ event: "Ragequit", pairsWith: "the deposit, openly", weak: true });
  if (f.sweepTx) rows.push({ event: "Recovery", pairsWith: "the one-time address", weak: true });

  const ownSide =
    t.direction === "out" ? "your BSC and Zcash wallets" : "your Zcash wallet to the note";
  let summary: string;
  if (f.ragequitTx) {
    summary = "The ragequit is public and returns the funds along the deposit's own trail.";
  } else if (small) {
    summary = `Spent after ${String(f.laterDepositsAtSpend)} later deposits, under the ${String(minLater)} the gate asks for: a small crowd to hide in.`;
  } else if (rows.length === 0) {
    summary = "Nothing public yet.";
  } else {
    summary = `Nothing links ${ownSide}.`;
  }
  return { rows, summary, weak: Boolean(f.ragequitTx) || small };
}
