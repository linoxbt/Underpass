import { waitRuleOf } from "./gate";
import { ANONYMITY_GATE_DEFAULTS } from "./pool";
import type { Transfer } from "./machine";

/**
 * The privacy receipt: each public event a transfer has left so far, and what an observer
 * could pair it with. Events that haven't happened are left out, so the receipt never claims
 * more than the transfer did; the summary says plainly when a step weakened the result.
 */
export type ReceiptRow = { event: string; pairsWith: string; weak?: boolean };
export type Receipt = { rows: ReceiptRow[]; summary: string; weak: boolean };

const count = (n: number) => `${String(n)} later ${n === 1 ? "deposit" : "deposits"}`;

const crowd = (n: number | undefined) =>
  n === undefined ? "the pool's other deposits" : `any of ${count(n)}`;

/** One hundredth of a BNB: amounts on this grid are common, anything finer stands out. */
const ROUND_WEI = 10n ** 16n;

export function privacyReceipt(
  t: Transfer,
  minLater: number = waitRuleOf(t.facts).minLaterDeposits,
  minAgeSeconds: number = waitRuleOf(t.facts).minAgeSeconds,
): Receipt {
  const f = t.facts;
  const rows: ReceiptRow[] = [];
  const few = f.laterDepositsAtSpend !== undefined && f.laterDepositsAtSpend < minLater;
  const soon = f.ageAtSpendSeconds !== undefined && f.ageAtSpendSeconds < minAgeSeconds;
  const small = few || soon;
  // The amount survives the pool: a distinctive one pairs a deposit with its withdrawal.
  // A part of a split spends a change note, whose value is never round; that says nothing
  // about the deposit, so it doesn't count against the part.
  const distinctive =
    !f.splitOf && f.noteValue !== undefined && BigInt(f.noteValue) % ROUND_WEI !== 0n;

  if (t.direction === "out") {
    if (f.depositTx) rows.push({ event: "Your deposit", pairsWith: "nothing past the pool" });
    if (f.splitPlan) {
      const n = f.splitChildren?.length ?? 0;
      rows.push({
        event: `Split withdrawal, ${String(n)} of ${String(f.splitParts ?? n)} parts sent`,
        pairsWith: "nothing by amount: no part equals the deposit, and the parts leave hours apart",
      });
    }
    if (f.withdrawTx)
      rows.push({
        event: f.splitIndex
          ? `Relayed withdrawal, part ${String(f.splitIndex)} of ${String(f.splitCount ?? f.splitIndex)}`
          : "Relayed withdrawal",
        pairsWith: crowd(f.laterDepositsAtSpend),
        weak: small,
      });
    // The user stopped the bridge and withdrew the BNB privately to a wallet they named.
    if (f.exitTx || f.exitedAt !== undefined)
      rows.push({
        event: "Withdrawal to your wallet",
        pairsWith: crowd(f.laterDepositsAtSpend),
        weak: small,
      });
    if (f.forwardTx)
      rows.push({ event: "Swap deposit", pairsWith: "the withdrawal (same address)" });
    if (f.holdAccount && (f.holdAmount || f.payoutIntentHash))
      rows.push({ event: "Private hold", pairsWith: "nothing public" });
    const parts = (f.payoutsDone?.length ?? 0) + (f.payoutParts?.length ?? 0);
    if (f.zcashTx || (f.payoutsDone?.length ?? 0) > 0)
      rows.push({
        event: parts > 1 ? `ZEC payout, in ${String(parts)} parts` : "ZEC payout",
        pairsWith: !f.holdAccount
          ? "the swap, by timing"
          : parts > 1
            ? "nothing by amount: no part equals the deposit, and each has its own time"
            : "any swap in the 2–12 h window",
      });
  } else {
    // The payment leaves the shielded pool to 1Click's address: its amount and time are
    // public, the sending wallet is not.
    // With the hold, the ZEC waits 2–12 h on the private shard and all of it is swapped, so
    // neither the time nor the exact amount carries over to the BNB arrival.
    const held = Boolean(f.holdAccount);
    if (f.zcashTx || (f.oneClickDepositAddress && t.step !== "funding" && t.step !== "draft"))
      rows.push({
        event: "ZEC payment",
        pairsWith: held ? "nothing public (held privately)" : "the BNB arrival, by amount and time",
      });
    if (held && (f.payoutAt !== undefined || f.payoutIntentHash))
      rows.push({ event: "Private hold", pairsWith: "nothing public" });
    if (f.depositTx) {
      rows.push({
        event: "BNB arrival",
        pairsWith: held
          ? "any ZEC swap in the 2–12 h window"
          : "the ZEC payment, by amount and time",
      });
      rows.push({ event: "Pool deposit", pairsWith: "the arrival (same address)" });
    }
    if (f.exitTx || f.exitedAt !== undefined)
      rows.push({
        event: f.exitToken === "USDT" ? "Withdrawal (as USDT)" : "Withdrawal",
        pairsWith: crowd(f.laterDepositsAtSpend),
        weak: small,
      });
  }
  if (f.ragequitTx) rows.push({ event: "Ragequit", pairsWith: "the deposit, openly", weak: true });
  if (f.sweepTx) rows.push({ event: "Recovery", pairsWith: "the one-time address", weak: true });

  const ownSide =
    t.direction === "in"
      ? "your Zcash wallet to the note"
      : f.exitTx || f.exitedAt !== undefined
        ? "your deposit to the wallet you withdrew to"
        : "your BSC and Zcash wallets";
  const spent = Boolean(f.withdrawTx ?? f.exitTx ?? f.exitedAt);
  let summary: string;
  if (f.ragequitTx) {
    summary = "The ragequit is public and returns the funds along the deposit's own trail.";
  } else if (f.sweepTx) {
    summary = "The recovery is public: it links the one-time address to where it was sent.";
  } else if (f.fastMode && (few || soon)) {
    summary = `You chose speed: spent after ${count(f.laterDepositsAtSpend ?? 0)} and ${String(Math.floor((f.ageAtSpendSeconds ?? 0) / 3600))} h, under the gate's ${String(minLater)} deposits and ${String(minAgeSeconds / 3600)} h. A small crowd to hide in.`;
  } else if (few) {
    summary = `Spent after ${count(f.laterDepositsAtSpend ?? 0)}, under the ${String(minLater)} the gate asks for: a small crowd to hide in.`;
  } else if (soon) {
    summary = `Spent ${String(Math.floor((f.ageAtSpendSeconds ?? 0) / 3600))} h after the deposit, under the ${String(minAgeSeconds / 3600)} h the gate asks for: easier to pair by timing.`;
  } else if (rows.length === 0) {
    summary = "Nothing public yet.";
  } else if (distinctive && spent) {
    summary = `Nothing links ${ownSide} on-chain, but the amount is unusual and can pair the deposit with the withdrawal.`;
  } else if (f.standardWait && f.laterDepositsAtSpend !== undefined && spent) {
    const full = ANONYMITY_GATE_DEFAULTS;
    summary = `Nothing links ${ownSide} on-chain. Standard wait: spent after ${count(f.laterDepositsAtSpend)} and ${String(Math.floor((f.ageAtSpendSeconds ?? 0) / 3600))} h. Full waits for ${String(full.minLaterDeposits)} and ${String(full.minAgeSeconds / 3600)} h, a larger crowd.`;
  } else {
    summary = `Nothing links ${ownSide}.`;
  }
  const weak = Boolean(f.ragequitTx ?? f.sweepTx) || small || (distinctive && spent);
  return { rows, summary, weak };
}
