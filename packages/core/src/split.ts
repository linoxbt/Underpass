/**
 * Split withdrawals for bridge out: the note leaves the pool in 2–5 parts of random size, at
 * random times, each through its own one-time address and swap, to up to 5 shielded
 * addresses. No single withdrawal then matches the deposit's amount, and the parts' times
 * spread out instead of pointing at one moment.
 *
 * The pool's partial withdrawal spends the note and leaves a change note (same label) for the
 * rest, so the parts go one after another: each spends the change of the one before.
 */

/** Most parts a bridge out can be split into. */
export const MAX_SPLIT_PARTS = 5;
/** Most shielded addresses the parts can go to. */
export const MAX_SPLIT_RECIPIENTS = 5;

/**
 * The least BNB one part pays out of the pool, in wei: 0.005 BNB. 1Click quotes BNB to ZEC
 * down to about 0.002 BNB; this keeps each part well clear of that after its gas.
 */
export const SPLIT_MIN_PART_WEI = 5n * 10n ** 15n;

/**
 * What each part sets aside for the relayer's fee on top of what it pays out: 0.0005 BNB.
 * The relayer charged about 0.00007 BNB per withdrawal in December 2026.
 */
export const SPLIT_FEE_ALLOWANCE_WEI = 5n * 10n ** 14n;

/** The wait between parts, drawn at random in this window. */
export const SPLIT_GAP = { minMs: 30 * 60_000, maxMs: 4 * 60 * 60_000 } as const;

/** One part still to send: when it may leave, its weight, and the shielded address it pays. */
export type SplitPart = { at: number; shareBps: number; to: string };

/** How many parts `amountWei` can be split into, each above the minimum: 1 means no split. */
export function maxSplitParts(amountWei: bigint): number {
  const per = SPLIT_MIN_PART_WEI + SPLIT_FEE_ALLOWANCE_WEI;
  const fit = amountWei / per;
  return Number(fit > BigInt(MAX_SPLIT_PARTS) ? BigInt(MAX_SPLIT_PARTS) : fit < 1n ? 1n : fit);
}

/** Why a split can't be made as asked, or null when it can. */
export function splitProblem(
  amountWei: bigint,
  parts: number,
  recipients: readonly string[],
): string | null {
  if (!Number.isInteger(parts) || parts < 2 || parts > MAX_SPLIT_PARTS) {
    return `Split into 2 to ${String(MAX_SPLIT_PARTS)} parts.`;
  }
  if (recipients.length < 1 || recipients.length > MAX_SPLIT_RECIPIENTS) {
    return `Give 1 to ${String(MAX_SPLIT_RECIPIENTS)} Zcash addresses.`;
  }
  if (recipients.length > parts) return "Use at most one address per part.";
  const lower = recipients.map((r) => r.trim().toLowerCase());
  if (new Set(lower).size !== lower.length) return "Each address can be listed only once.";
  const most = maxSplitParts(amountWei);
  if (parts > most) {
    return most < 2
      ? "This amount is too small to split."
      : `This amount splits into at most ${String(most)} parts.`;
  }
  return null;
}

/**
 * Plans the parts: the first leaves `now`, each next one a random gap later; weights in
 * [0.5, 1.5) as basis points; every address gets at least one part and the rest go to random
 * addresses, in a random order. `rand` must give values in [0, 1); pass a cryptographic source
 * in the app.
 */
export function planSplit(
  now: number,
  parts: number,
  recipients: readonly string[],
  rand: () => number,
): SplitPart[] {
  if (parts < 1 || recipients.length < 1 || recipients.length > parts) {
    throw new RangeError("planSplit needs 1+ parts and between 1 and `parts` recipients");
  }
  const to = [...recipients];
  while (to.length < parts) to.push(recipients[Math.floor(rand() * recipients.length)] ?? "");
  for (let i = to.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [to[i], to[j]] = [to[j] ?? "", to[i] ?? ""];
  }
  const out: SplitPart[] = [];
  let at = now;
  for (let i = 0; i < parts; i++) {
    if (i > 0) at += SPLIT_GAP.minMs + Math.floor(rand() * (SPLIT_GAP.maxMs - SPLIT_GAP.minMs));
    out.push({ at, shareBps: Math.floor((0.5 + rand()) * 10_000), to: to[i] ?? "" });
  }
  return out;
}

/**
 * What the next part pays out of a note worth `noteValue`, in wei, or null when it takes the
 * whole note: the last part, or a note too small to leave every later part its minimum. Each
 * part gets the minimum plus its weight's share of what is above everyone's minimum and fee
 * allowance, so whatever this part takes, the change still covers the parts after it.
 */
export function nextSplitAmount(noteValue: bigint, remaining: readonly SplitPart[]): bigint | null {
  const [head] = remaining;
  if (!head || remaining.length <= 1) return null;
  const k = BigInt(remaining.length);
  const spare = noteValue - k * (SPLIT_MIN_PART_WEI + SPLIT_FEE_ALLOWANCE_WEI);
  if (spare < 0n) return null;
  const total = remaining.reduce((a, p) => a + BigInt(p.shareBps), 0n);
  if (total <= 0n) return null;
  return SPLIT_MIN_PART_WEI + (spare * BigInt(head.shareBps)) / total;
}
