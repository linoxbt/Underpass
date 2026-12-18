import { Groth16Prover, type IGroth16Prover } from "@0xbow/privacy-pools-v2-sdk";
import type { ProveRequest, ProveResponse } from "./messages";

type FullProve = IGroth16Prover["fullProve"];
type ProveResult = Awaited<ReturnType<FullProve>>;

/** How many proofs are running, so the UI can say so. */
let active = 0;
const listeners = new Set<(n: number) => void>();
export function onProving(fn: (running: number) => void): () => void {
  listeners.add(fn);
  fn(active);
  return () => {
    listeners.delete(fn);
  };
}
function setActive(n: number) {
  active = n;
  listeners.forEach((fn) => fn(n));
}

/**
 * The SDK's prover with `fullProve` moved into a Web Worker. Verification stays on the main
 * thread (it is fast). Where workers are unavailable, proving falls back to the SDK's own
 * main-thread prover, so nothing breaks, it just blocks the page while it runs.
 */
export class WorkerGroth16Prover implements IGroth16Prover {
  private readonly fallback = new Groth16Prover();
  private worker: Worker | null | undefined;
  private nextId = 1;
  private readonly pending = new Map<
    number,
    { resolve: (r: ProveResult) => void; reject: (e: Error) => void }
  >();

  private getWorker(): Worker | null {
    if (this.worker !== undefined) return this.worker;
    try {
      // Built from ./prove.worker.ts by scripts/build-worker.mjs before `next dev` and `next build`.
      const w = new Worker("/prover.worker.js");
      w.onmessage = (e: MessageEvent<ProveResponse>) => {
        const job = this.pending.get(e.data.id);
        if (!job) return;
        this.pending.delete(e.data.id);
        if (e.data.ok) {
          job.resolve({ proof: e.data.proof, publicSignals: e.data.publicSignals } as ProveResult);
        } else {
          job.reject(new Error(`Proof generation failed: ${e.data.error}`));
        }
      };
      w.onerror = (e) => {
        // A crashed worker fails every job it held; the next proof starts a fresh one.
        const err = new Error(`The proving worker stopped: ${e.message}`);
        this.pending.forEach((job) => job.reject(err));
        this.pending.clear();
        w.terminate();
        this.worker = undefined;
      };
      this.worker = w;
    } catch {
      this.worker = null;
    }
    return this.worker;
  }

  async fullProve(...args: Parameters<FullProve>): Promise<ProveResult> {
    const [input, wasm, provingKey] = args;
    setActive(active + 1);
    try {
      const worker = typeof Worker === "undefined" ? null : this.getWorker();
      if (!worker) return await this.fallback.fullProve(input, wasm, provingKey);
      const id = this.nextId++;
      return await new Promise<ProveResult>((resolve, reject) => {
        this.pending.set(id, { resolve, reject });
        // Copies, not transfers: the SDK caches these buffers for the next proof.
        const msg: ProveRequest = {
          id,
          input: input as Record<string, unknown>,
          wasm: wasm.slice(),
          provingKey: provingKey.slice(),
        };
        worker.postMessage(msg);
      });
    } finally {
      setActive(active - 1);
    }
  }

  verify(...args: Parameters<IGroth16Prover["verify"]>): ReturnType<IGroth16Prover["verify"]> {
    return this.fallback.verify(...args);
  }
}

let shared: WorkerGroth16Prover | undefined;
/** One prover (and so one worker) for every pool session on the page. */
export function sharedProver(): WorkerGroth16Prover {
  shared ??= new WorkerGroth16Prover();
  return shared;
}
