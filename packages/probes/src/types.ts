/**
 * pass: the check ran and the answer is yes.
 * fail: the check ran and the answer is no; the spec's fallback applies.
 * partial: some of it works, or the evidence is indirect. `detail` says which.
 * needs-you: needs a wallet, funds or input only the user has; `detail` says what.
 * error: the check could not run (network, bad response). Not an answer.
 */
export type ProbeStatus = "pass" | "fail" | "partial" | "needs-you" | "error";

export type ProbeResult = {
  status: ProbeStatus;
  /** One or two sentences a reader can act on. */
  detail: string;
  /** Raw facts behind the verdict: response fields, error messages, counts. */
  evidence?: Record<string, unknown>;
};

export type Probe = {
  /** Short stable id, e.g. "q1" or "infra.relayer". Used to pick probes on the command line. */
  id: string;
  /** The spec question this answers, word for word where one exists. */
  question: string;
  run: (ctx: ProbeContext) => Promise<ProbeResult>;
};

export type ProbeContext = {
  /** Optional inputs from the environment; probes say which ones they read. */
  env: Readonly<Record<string, string | undefined>>;
  log: (message: string) => void;
};
