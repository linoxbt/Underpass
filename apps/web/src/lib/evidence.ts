import type { Transfer } from "@underpass/core";
import { bscAddress, bscTx, fmtBnb, fmtZec, zecTx, fmtOutIn } from "./format";
import { network } from "./network";

/** One public, checkable step of a transfer. */
export type EvidenceRow = {
  step: string;
  chain: "BNB Chain" | "Zcash" | "NEAR Intents";
  /** A transaction hash, address or status anyone can look up. */
  ref: string;
  url?: string;
};

/** The NEAR Intents explorer lists each 1Click swap under its deposit address. */
export const intentsSwap = (depositAddress: string) =>
  `https://explorer.near-intents.org/transactions/${depositAddress}`;

/**
 * Every on-chain step of a transfer, in the order it happened, with an explorer link.
 *
 * Only references that are already public go in: transaction hashes, the one-time
 * address and the 1Click deposit addresses. The Zcash recipient and the private
 * NEAR account stay out, because sharing them would link more than the chain shows.
 */
export function evidenceRows(t: Transfer): EvidenceRow[] {
  const f = t.facts;
  const rows: EvidenceRow[] = [];
  const bsc = (step: string, hash: string | undefined) => {
    if (hash) rows.push({ step, chain: "BNB Chain", ref: hash, url: bscTx(hash) });
  };
  const swap = (step: string, address: string | undefined) => {
    if (address)
      rows.push({ step, chain: "NEAR Intents", ref: address, url: intentsSwap(address) });
  };
  const zec = (step: string, hash: string | undefined) => {
    if (hash) rows.push({ step, chain: "Zcash", ref: hash, url: zecTx(hash) });
  };

  // Once 1Click reports on the swap, its own word for the setting; before that, what was asked.
  const mainSwap = f.swapConfidentiality
    ? `1Click swap (1Click reports confidentiality: ${f.swapConfidentiality})`
    : "1Click swap (confidential)";

  if (t.direction === "out") {
    bsc("Pool deposit", f.depositTx);
    bsc(
      f.splitIndex
        ? `Relayed withdrawal (part ${String(f.splitIndex)} of ${String(f.splitCount ?? f.splitIndex)})`
        : "Relayed withdrawal",
      f.withdrawTx,
    );
    if (f.oneTimeBscAddress && !f.forwardTx) {
      rows.push({
        step: "One-time address",
        chain: "BNB Chain",
        ref: f.oneTimeBscAddress,
        url: bscAddress(f.oneTimeBscAddress),
      });
    }
    bsc("Forward to 1Click", f.forwardTx);
    swap(mainSwap, f.oneClickDepositAddress);
    // A split release pays in parts; each part is its own public swap and Zcash payout.
    const done = f.payoutsDone ?? [];
    const total = done.length + (f.payoutParts?.length ?? 0);
    const of = (i: number) => (total > 1 ? ` (part ${String(i)} of ${String(total)})` : "");
    done.forEach((p, i) => {
      swap(`Private payout swap${of(i + 1)}`, p.depositAddress);
      zec(`Shielded ZEC payout${of(i + 1)}`, p.zcashTx);
    });
    // Once a split release is finished, its last part is in the list too.
    if (done.length === 0 || (f.payoutParts?.length ?? 0) > 0) {
      swap(`Private payout swap${of(done.length + 1)}`, f.payoutDepositAddress);
      zec(`Shielded ZEC payout${of(done.length + 1)}`, f.zcashTx);
    }
    bsc(f.exitToken === "USDT" ? "Private withdrawal (as USDT)" : "Private withdrawal", f.exitTx);
    bsc("Ragequit", f.ragequitTx);
    bsc("Recovery", f.sweepTx);
  } else {
    zec("Shielded ZEC payment", f.zcashTx);
    swap(mainSwap, f.oneClickDepositAddress);
    swap("Private release swap", f.payoutDepositAddress);
    // An emptied Pocket sends what is left back to Zcash through its own 1Click swap.
    swap("Leftover back to Zcash", f.groupRest?.depositAddress);
    bsc("Pool deposit", f.depositTx);
    bsc(f.exitToken === "USDT" ? "Withdrawal (as USDT)" : "Withdrawal", f.exitTx);
    bsc("Ragequit", f.ragequitTx);
    bsc("Recovery", f.sweepTx);
  }
  return rows;
}

/**
 * A markdown table of a transfer's evidence. It links the deposit to the payout, so the app
 * only copies it after the user confirms they mean to reveal that.
 */
export function evidenceMarkdown(t: Transfer): string {
  const f = t.facts;
  const what =
    t.direction === "out"
      ? `Keep in Zcash: ${fmtOutIn(f)} → ${f.amountOut ? fmtZec(f.amountOut) : "ZEC"}`
      : `Bring back: ${f.amountIn ? fmtZec(f.amountIn) : "ZEC"} → ${f.noteValue ? fmtBnb(f.noteValue) : "BNB"}`;
  const lines = [
    `**${what}** (${network.network}, ${new Date(t.createdAt).toISOString().slice(0, 10)}, step: ${t.step})`,
    "",
    "| Step | Chain | Hash or address |",
    "| --- | --- | --- |",
    ...evidenceRows(t).map(
      (r) => `| ${r.step} | ${r.chain} | ${r.url ? `[${r.ref}](${r.url})` : r.ref} |`,
    ),
  ];
  return lines.join("\n");
}
