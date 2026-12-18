import type { OutTransfer, Transfer } from "@underpass/core";

/**
 * A bridge-out draft whose deposit the wallet may already have sent: its note is prepared.
 * Kept apart from out.ts so the session can check it without loading the pool SDK.
 */
export function draftMayHaveDeposited(t: Transfer): t is OutTransfer {
  return t.direction === "out" && t.step === "draft" && Boolean(t.facts.noteCommitment);
}
