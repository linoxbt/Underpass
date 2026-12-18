/** Messages between the page and the proving worker. */
export type ProveRequest = {
  id: number;
  input: Record<string, unknown>;
  wasm: Uint8Array;
  provingKey: Uint8Array;
};

export type ProveResponse =
  | { id: number; ok: true; proof: unknown; publicSignals: unknown }
  | { id: number; ok: false; error: string };
