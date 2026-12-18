/// <reference lib="webworker" />
import { groth16 } from "snarkjs";
import type { ProveRequest, ProveResponse } from "./messages";

/**
 * Groth16 proving off the main thread. Witness generation and proving for a Privacy Pools
 * withdrawal take seconds of CPU; in a worker the page stays responsive while they run.
 * Circuit files arrive once and are kept here, so later proofs don't copy them again.
 */
declare const self: DedicatedWorkerGlobalScope;

const files = new Map<number, Uint8Array>();

self.onmessage = async (e: MessageEvent<ProveRequest>) => {
  const { id, input, wasmId, keyId } = e.data;
  if (e.data.wasm) files.set(wasmId, e.data.wasm);
  if (e.data.provingKey) files.set(keyId, e.data.provingKey);
  let reply: ProveResponse;
  try {
    const wasm = files.get(wasmId);
    const provingKey = files.get(keyId);
    if (!wasm || !provingKey) throw new Error("circuit files missing in the worker");
    const { proof, publicSignals } = await groth16.fullProve(input, wasm, provingKey);
    reply = { id, ok: true, proof, publicSignals };
  } catch (err) {
    reply = { id, ok: false, error: err instanceof Error ? err.message : String(err) };
  }
  self.postMessage(reply);
};
