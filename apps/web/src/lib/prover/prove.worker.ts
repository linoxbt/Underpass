/// <reference lib="webworker" />
import { groth16 } from "snarkjs";
import type { ProveRequest, ProveResponse } from "./messages";

/**
 * Groth16 proving off the main thread. Witness generation and proving for a Privacy Pools
 * withdrawal take seconds of CPU; in a worker the page stays responsive while they run.
 */
declare const self: DedicatedWorkerGlobalScope;

self.onmessage = async (e: MessageEvent<ProveRequest>) => {
  const { id, input, wasm, provingKey } = e.data;
  let reply: ProveResponse;
  try {
    const { proof, publicSignals } = await groth16.fullProve(input, wasm, provingKey);
    reply = { id, ok: true, proof, publicSignals };
  } catch (err) {
    reply = { id, ok: false, error: err instanceof Error ? err.message : String(err) };
  }
  self.postMessage(reply);
};
