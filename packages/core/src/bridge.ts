/** Which way value moves. Bridge out: BSC pool note to shielded ZEC. Bridge in: the reverse. */
export type Direction = "out" | "in";

/** Opaque local id for one transfer. Never derived from an address or amount. */
export type TransferId = string & { readonly __brand: "TransferId" };

export function newTransferId(): TransferId {
  return globalThis.crypto.randomUUID() as TransferId;
}
