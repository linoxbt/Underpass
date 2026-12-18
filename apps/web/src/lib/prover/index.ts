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

/** How long an idle proving worker is kept before it is stopped. */
export const WORKER_IDLE_MS = 5 * 60_000;

/**
 * The SDK's prover with `fullProve` moved into a Web Worker. Verification stays on the main
 * thread (it is fast). Where workers are unavailable, or the worker script fails to load,
 * proving falls back to the SDK's own main-thread prover: slower, but nothing breaks.
 */
export class WorkerGroth16Prover implements IGroth16Prover {
  private readonly fallback = new Groth16Prover();
  private worker: Worker | null | undefined;
  /** Whether the current worker has answered at least once (so it loaded). */
  private answered = false;
  private nextId = 1;
  private readonly pending = new Map<
    number,
    { args: Parameters<FullProve>; resolve: (r: ProveResult) => void; reject: (e: Error) => void }
  >();
  /** Circuit buffers get a stable id; the worker keeps the ones it has been sent. */
  private readonly fileIds = new WeakMap<Uint8Array, number>();
  private nextFileId = 1;
  private sent = new Set<number>();
  private idleTimer: ReturnType<typeof setTimeout> | undefined;

  /**
   * The worker holds the circuit files (tens of megabytes). Once no proof has run for a while
   * it is stopped and the memory freed; the next proof starts a fresh one and sends them again.
   */
  private scheduleRelease(): void {
    clearTimeout(this.idleTimer);
    this.idleTimer = setTimeout(() => {
      if (this.pending.size || !this.worker) return;
      this.worker.terminate();
      this.worker = undefined;
      this.sent = new Set();
    }, WORKER_IDLE_MS);
  }

  private fileId(buf: Uint8Array): number {
    let id = this.fileIds.get(buf);
    if (id === undefined) {
      id = this.nextFileId++;
      this.fileIds.set(buf, id);
    }
    return id;
  }

  private getWorker(): Worker | null {
    if (this.worker !== undefined) return this.worker;
    try {
      // Built from ./prove.worker.ts by scripts/build-worker.mjs before `next dev` and `next build`.
      const w = new Worker("/prover.worker.js");
      this.answered = false;
      this.sent = new Set();
      w.onmessage = (e: MessageEvent<ProveResponse>) => {
        this.answered = true;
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
        w.terminate();
        const jobs = [...this.pending.values()];
        this.pending.clear();
        if (!this.answered) {
          // The script never ran (a 404, a CSP block): prove on the main thread from now on.
          this.worker = null;
          for (const job of jobs)
            this.fallback.fullProve(...job.args).then(job.resolve, job.reject);
          return;
        }
        // A worker that crashed mid-proof fails its jobs; the next proof starts a fresh one.
        this.worker = undefined;
        const err = new Error(`The proving worker stopped: ${e.message}`);
        for (const job of jobs) job.reject(err);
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
      clearTimeout(this.idleTimer);
      const worker = typeof Worker === "undefined" ? null : this.getWorker();
      if (!worker) return await this.fallback.fullProve(input, wasm, provingKey);
      const id = this.nextId++;
      const wasmId = this.fileId(wasm);
      const keyId = this.fileId(provingKey);
      return await new Promise<ProveResult>((resolve, reject) => {
        this.pending.set(id, { args, resolve, reject });
        // Copies, not transfers: the SDK caches these buffers for the next proof. Each file
        // goes over once per worker; after that the worker uses its own copy.
        const msg: ProveRequest = {
          id,
          input: input as Record<string, unknown>,
          wasmId,
          keyId,
          ...(this.sent.has(wasmId) ? {} : { wasm: wasm.slice() }),
          ...(this.sent.has(keyId) ? {} : { provingKey: provingKey.slice() }),
        };
        this.sent.add(wasmId).add(keyId);
        worker.postMessage(msg);
      });
    } finally {
      setActive(active - 1);
      if (this.worker) this.scheduleRelease();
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
