/**
 * Decisions a flow makes when it resumes after a reload, kept pure so every branch is tested.
 * Each one answers: given what the chain and 1Click say now, what has already happened?
 */

/** How long a relayed withdrawal gets to land before the flow gives up and quotes again. */
export const WITHDRAW_GRACE_MS = 10 * 60_000;

export type WithdrawingCheck = {
  /** The pool reports the note as spent. */
  noteSpent: boolean;
  /** Wei on the one-time address; only the withdrawal pays it. */
  oneTimeBalance: bigint;
  /** Milliseconds since the quote was accepted and the relay request sent. */
  sinceQuoteMs: number;
};

/**
 * A withdrawal found in flight after a reload. Funds on the one-time address prove it landed
 * even if note discovery lags; otherwise the relayer gets a grace period before a new quote.
 */
export function resumeWithdrawing(c: WithdrawingCheck): "confirmed" | "wait" | "failed" {
  if (c.noteSpent || c.oneTimeBalance > 0n) return "confirmed";
  if (c.sinceQuoteMs < WITHDRAW_GRACE_MS) return "wait";
  return "failed";
}

export type SignedSendCheck = {
  /** A signed transaction is saved in the transfer. */
  recorded: boolean;
  /** Its receipt, if mined. */
  receipt: "success" | "reverted" | "none";
  /** The nonce the saved transaction uses. */
  txNonce: number;
  /** The sending address's nonce counting pending transactions. */
  pendingNonce: number;
  /** The sending address's nonce counting only mined transactions. */
  latestNonce: number;
};

/**
 * A transaction from a one-time address (the forward into 1Click, or a sweep). It is signed
 * and saved before broadcast, so a reload can tell "never left" (the address hasn't used that
 * nonce: send the saved bytes again) from "sent and waiting" without ever signing a second
 * transfer of the same funds.
 */
export function resumeSignedSend(
  c: SignedSendCheck,
): "send" | "track" | "rebroadcast" | "wait" | "reverted" | "replaced" {
  if (!c.recorded) return "send";
  if (c.receipt === "success") return "track";
  if (c.receipt === "reverted") return "reverted";
  // The nonce was mined but not under this hash: an earlier signing of the same send landed.
  if (c.latestNonce > c.txNonce) return "replaced";
  return c.pendingNonce <= c.txNonce ? "rebroadcast" : "wait";
}

/**
 * A rebroadcast the node rejected outright (for example, its gas price is now too low). The
 * nonce is still unused, so signing again with that same nonce is safe: at most one of the two
 * can ever be mined, and `replaced` covers the case where the older one wins.
 */
export function isDroppedSendError(message: string): boolean {
  return /underpriced|fee too low|less than block base fee|gas price too low|max fee per gas/i.test(
    message,
  );
}

export type InDepositCheck = {
  /** The one-time pool account already holds a note. */
  hasNote: boolean;
  /** The one-time address has a transaction in the mempool (keystore or deposit). */
  pendingTx: boolean;
  /** Wei on the one-time address. */
  balance: bigint;
  /** Wei the deposit needs, gas excluded. */
  depositWei: bigint;
};

/**
 * Bridge in at `received`. A note already in the one-time pool account means the deposit
 * went through before a reload; record it rather than wait for BNB that was already spent.
 */
export function resumeInDeposit(c: InDepositCheck): "record" | "deposit" | "wait" {
  if (c.hasNote) return "record";
  if (c.pendingTx) return "wait";
  return c.balance > c.depositWei ? "deposit" : "wait";
}
