/**
 * Messages between the page and the proving worker. Circuit files are sent once per worker
 * and cached there by id; later proofs send only the ids.
 */
export type ProveRequest = {
  id: number;
  input: Record<string, unknown>;
  wasmId: number;
  keyId: number;
  wasm?: Uint8Array;
  provingKey?: Uint8Array;
};

export type ProveResponse =
  | { id: number; ok: true; proof: unknown; publicSignals: unknown }
  | { id: number; ok: false; error: string };
