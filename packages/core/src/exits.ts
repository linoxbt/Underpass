/**
 * Deposits that left the pool by a public exit (a ragequit). A ragequit names the note it
 * exits and is sent by the original depositor, so anyone can pair it with its deposit. Such a
 * deposit hides no one: it can't have funded anyone else's withdrawal. Counting it in a crowd,
 * a wait or an anonymity rule overstates the privacy, so every count leaves it out.
 */

/** A deposit row as the ASP's public event snapshot gives it. */
export type SnapshotDepositRow = {
  outputCommitment: string;
  depositAddress: string;
  asset: string;
  depositedValue: string;
  blockNumber: string;
};

/** A ragequit row as the ASP's public event snapshot gives it. */
export type SnapshotExitRow = {
  commitment: string;
  ragequitter: string;
  asset: string;
  withdrawnValue: string;
  blockNumber: string;
};

/**
 * The output commitments of the deposits a ragequit has exited, matched one to one.
 *
 * Most ragequits exit the deposit's own note, so the commitments are equal. A note that was
 * partly withdrawn first has a newer commitment; the ragequit is still sent by the depositor,
 * so it is paired with that address's earlier unmatched deposit of the same asset holding at
 * least what left, the closest in size. That pairing is what an analyst would make too.
 */
export function publiclyExitedDeposits(
  deposits: readonly SnapshotDepositRow[],
  exits: readonly SnapshotExitRow[],
): Set<string> {
  const byCommitment = new Map(deposits.map((d) => [d.outputCommitment, d]));
  const out = new Set<string>();
  const rest: SnapshotExitRow[] = [];
  for (const e of exits) {
    if (byCommitment.has(e.commitment)) out.add(e.commitment);
    else rest.push(e);
  }
  const lc = (s: string) => s.toLowerCase();
  for (const e of [...rest].sort((a, b) => Number(a.blockNumber) - Number(b.blockNumber))) {
    const left = BigInt(e.withdrawnValue);
    let best: SnapshotDepositRow | undefined;
    for (const d of deposits) {
      if (out.has(d.outputCommitment)) continue;
      if (lc(d.depositAddress) !== lc(e.ragequitter) || lc(d.asset) !== lc(e.asset)) continue;
      if (Number(d.blockNumber) >= Number(e.blockNumber)) continue;
      const v = BigInt(d.depositedValue);
      if (v < left) continue;
      if (!best || v < BigInt(best.depositedValue)) best = d;
    }
    if (best) out.add(best.outputCommitment);
  }
  return out;
}
