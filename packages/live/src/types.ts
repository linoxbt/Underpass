/**
 * pass: the check ran and the answer is yes.
 * fail: the check ran and the answer is no; the fallback applies.
 * partial: some of it works, or the evidence is indirect. `detail` says which.
 * needs-you: needs a wallet, funds or input only the user has; `detail` says what.
 * error: the check could not run (network, bad response). Not an answer.
 */
export type LiveCheckStatus = "pass" | "fail" | "partial" | "needs-you" | "error";

export type LiveCheckResult = {
  status: LiveCheckStatus;
  /** One or two sentences a reader can act on. */
  detail: string;
  /** Raw facts behind the verdict: response fields, error messages, counts. */
  evidence?: Record<string, unknown>;
};

export type LiveCheck = {
  /** Short stable id, e.g. "q1" or "infra.relayer". Used to pick checks on the command line. */
  id: string;
  /** The question this answers, word for word where one exists. */
  question: string;
  run: (ctx: LiveCheckContext) => Promise<LiveCheckResult>;
};

export type LiveCheckContext = {
  /** Optional inputs from the environment; checks say which ones they read. */
  env: Readonly<Record<string, string | undefined>>;
  log: (message: string) => void;
};
