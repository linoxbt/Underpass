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

  if (t.direction === "out") {
    bsc("Pool deposit", f.depositTx);
    bsc("Relayed withdrawal", f.withdrawTx);
    if (f.oneTimeBscAddress && !f.forwardTx) {
      rows.push({
        step: "One-time address",
        chain: "BNB Chain",
        ref: f.oneTimeBscAddress,
        url: bscAddress(f.oneTimeBscAddress),
      });
    }
    bsc("Forward to 1Click", f.forwardTx);
    swap("1Click swap (confidential)", f.oneClickDepositAddress);
    swap("Private payout swap", f.payoutDepositAddress);
    zec("Shielded ZEC payout", f.zcashTx);
    bsc(f.exitToken === "USDT" ? "Private withdrawal (as USDT)" : "Private withdrawal", f.exitTx);
    bsc("Ragequit", f.ragequitTx);
    bsc("Recovery", f.sweepTx);
  } else {
    zec("Shielded ZEC payment", f.zcashTx);
    swap("1Click swap (confidential)", f.oneClickDepositAddress);
    swap("Private release swap", f.payoutDepositAddress);
    bsc("Pool deposit", f.depositTx);
    bsc(f.exitToken === "USDT" ? "Private exit (as USDT)" : "Private exit", f.exitTx);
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
      ? `Bridge out: ${fmtOutIn(f)} → ${f.amountOut ? fmtZec(f.amountOut) : "ZEC"}`
      : `Bridge in: ${f.amountIn ? fmtZec(f.amountIn) : "ZEC"} → ${f.noteValue ? fmtBnb(f.noteValue) : "BNB"}`;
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
