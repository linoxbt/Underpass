/** Which way value moves. Phase 4 adds the full state machine for each. */
export type Direction = "out" | "in";

/** Bridge out: BSC pool note to shielded ZEC. Bridge in: shielded ZEC to a BSC pool note. */
export const DIRECTIONS: readonly Direction[] = ["out", "in"];

/** Opaque local id for one transfer. Never derived from an address or amount. */
export type TransferId = string & { readonly __brand: "TransferId" };

export function newTransferId(): TransferId {
  return globalThis.crypto.randomUUID() as TransferId;
}
