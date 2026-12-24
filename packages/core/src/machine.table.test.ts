import { describe, expect, it } from "vitest";
import type { TransferId } from "./bridge";
import {
  IN_STEPS,
  IN_TERMINAL,
  InvalidTransition,
  OUT_STEPS,
  OUT_TERMINAL,
  STEP_LABELS,
  applyEvent,
  canAutoRetry,
  createTransfer,
  isTerminal,
  needsSweep,
  nextStep,
  retryTransfer,
  type InEvent,
  type InStep,
  type InTransfer,
  type OutEvent,
  type OutStep,
  type OutTransfer,
} from "./machine";

/**
 * The transition tables written out a second time, by hand, as the reference. Every (step, event)
 * pair is checked against the machine: listed pairs must go where listed, every other pair
 * must throw. A change to the machine that isn't also made here fails this file.
 */
const OUT_TABLE: Record<OutStep, Partial<Record<OutEvent, OutStep>>> = {
  draft: { deposit_sent: "depositing" },
  depositing: { deposit_confirmed: "awaiting_asp" },
  awaiting_asp: { asp_approved: "gated", asp_rejected: "rejected", ragequit_sent: "ragequitting" },
  gated: {
    gate_passed: "quoting",
    split_started: "splitting",
    asp_rejected: "rejected",
    exit_sent: "exiting",
    ragequit_sent: "ragequitting",
  },
  splitting: { split_finished: "split", exit_sent: "exiting", ragequit_sent: "ragequitting" },
  quoting: { quote_accepted: "withdrawing", quote_expired: "gated" },
  withdrawing: { withdraw_confirmed: "swapping", withdraw_failed: "gated" },
  swapping: { swap_succeeded: "delivered", swap_to_hold: "holding", swap_refunded: "refunded" },
  holding: { payout_sent: "paying_out" },
  paying_out: {
    payout_succeeded: "delivered",
    payout_part_paid: "holding",
    payout_refunded: "holding",
  },
  delivered: {},
  split: {},
  exiting: { exit_confirmed: "withdrawn", exit_failed: "gated" },
  withdrawn: {},
  rejected: { ragequit_sent: "ragequitting" },
  ragequitting: { ragequit_confirmed: "exited" },
  exited: {},
  refunded: { swept: "swept" },
  swept: {},
  failed: { swept: "swept" },
};

const IN_TABLE: Record<InStep, Partial<Record<InEvent, InStep>>> = {
  draft: { quote_accepted: "funding", link_created: "requested" },
  requested: { payment_received: "received", link_cancelled: "cancelled" },
  funding: { zec_sent: "swapping", quote_expired: "draft" },
  swapping: {
    swap_succeeded: "received",
    swap_to_hold: "holding",
    group_funded: "paying_group",
    pocket_funded: "pocket",
    swap_refunded: "refunded",
  },
  holding: { payout_sent: "paying_out" },
  paying_out: { payout_succeeded: "received", payout_refunded: "holding" },
  paying_group: { group_paid: "paid" },
  pocket: { group_paid: "paid" },
  received: { deposit_sent: "depositing" },
  depositing: { deposit_confirmed: "awaiting_asp" },
  awaiting_asp: {
    asp_approved: "in_pool",
    asp_rejected: "rejected",
    ragequit_sent: "ragequitting",
  },
  in_pool: { exit_sent: "exiting", asp_rejected: "rejected", ragequit_sent: "ragequitting" },
  exiting: { exit_confirmed: "withdrawn", exit_failed: "in_pool" },
  withdrawn: {},
  paid: {},
  rejected: { ragequit_sent: "ragequitting" },
  ragequitting: { ragequit_confirmed: "exited" },
  exited: { swept: "swept" },
  refunded: {},
  swept: {},
  cancelled: { swept: "swept" },
  failed: { swept: "swept" },
};

const OUT_EVENTS: readonly OutEvent[] = [
  "deposit_sent",
  "deposit_confirmed",
  "asp_approved",
  "asp_rejected",
  "gate_passed",
  "split_started",
  "split_finished",
  "quote_accepted",
  "quote_expired",
  "withdraw_confirmed",
  "withdraw_failed",
  "swap_succeeded",
  "swap_to_hold",
  "swap_refunded",
  "payout_sent",
  "payout_succeeded",
  "payout_part_paid",
  "payout_refunded",
  "ragequit_sent",
  "ragequit_confirmed",
  "swept",
];

const IN_EVENTS: readonly InEvent[] = [
  "link_created",
  "link_cancelled",
  "group_funded",
  "pocket_funded",
  "group_paid",
  "payment_received",
  "quote_accepted",
  "quote_expired",
  "zec_sent",
  "swap_succeeded",
  "swap_to_hold",
  "swap_refunded",
  "payout_sent",
  "payout_succeeded",
  "payout_refunded",
  "deposit_sent",
  "deposit_confirmed",
  "asp_approved",
  "asp_rejected",
  "exit_sent",
  "exit_confirmed",
  "exit_failed",
  "ragequit_sent",
  "ragequit_confirmed",
  "swept",
];

const id = "t-table" as TransferId;

/** Steps reachable from draft by ordinary events (fail and retry aside). */
function reachable<S extends string>(table: Record<S, Partial<Record<string, S>>>, from: S) {
  const seen = new Set<S>([from]);
  const queue = [from];
  while (queue.length) {
    const s = queue.shift() as S;
    for (const n of Object.values(table[s]) as S[]) {
      if (!seen.has(n)) {
        seen.add(n);
        queue.push(n);
      }
    }
  }
  return seen;
}

/** A transfer sitting at `step`, built by the shortest event path from draft. */
function outAt(step: OutStep): OutTransfer {
  const path = shortestPath(OUT_TABLE, "draft", step);
  return path.reduce<OutTransfer>(
    (t, e, i) => applyEvent(t, e as OutEvent, 10 + i),
    createTransfer("out", "mainnet", id, 1),
  );
}
function inAt(step: InStep): InTransfer {
  const path = shortestPath(IN_TABLE, "draft", step);
  return path.reduce<InTransfer>(
    (t, e, i) => applyEvent(t, e as InEvent, 10 + i),
    createTransfer("in", "mainnet", id, 1),
  );
}
function shortestPath<S extends string>(
  table: Record<S, Partial<Record<string, S>>>,
  from: S,
  to: S,
): string[] {
  const prev = new Map<S, [S, string]>();
  const queue = [from];
  const seen = new Set<S>([from]);
  while (queue.length) {
    const s = queue.shift() as S;
    if (s === to) break;
    for (const [e, n] of Object.entries(table[s]) as [string, S][]) {
      if (!seen.has(n)) {
        seen.add(n);
        prev.set(n, [s, e]);
        queue.push(n);
      }
    }
  }
  const path: string[] = [];
  for (let s = to; s !== from;) {
    const p = prev.get(s);
    if (!p) throw new Error(`${to} is unreachable`);
    path.unshift(p[1]);
    s = p[0];
  }
  return path;
}

type Table = Record<string, Partial<Record<string, string>>>;
type TableCase = {
  dir: "out" | "in";
  steps: readonly string[];
  events: readonly string[];
  table: Table;
  terminal: readonly string[];
};
const CASES: TableCase[] = [
  { dir: "out", steps: OUT_STEPS, events: OUT_EVENTS, table: OUT_TABLE, terminal: OUT_TERMINAL },
  { dir: "in", steps: IN_STEPS, events: IN_EVENTS, table: IN_TABLE, terminal: IN_TERMINAL },
];

describe.each(CASES)("bridge $dir transition table", ({ dir, steps, events, table, terminal }) => {
  it("the table names exactly the machine's steps", () => {
    expect(Object.keys(table).sort()).toEqual([...steps].sort());
  });

  it("every step has a label", () => {
    for (const s of steps) expect(STEP_LABELS[s as OutStep | InStep]).toBeTruthy();
  });

  const pairs = steps.flatMap((s) => events.map((e) => [s, e] as const));
  it.each(pairs)("%s + %s", (step, event) => {
    const expected = table[step]?.[event];
    const run = () =>
      dir === "out"
        ? nextStep("out", step as OutStep, event as OutEvent)
        : nextStep("in", step as InStep, event as InEvent);
    if (expected) expect(run()).toBe(expected);
    else expect(run).toThrow(InvalidTransition);
  });

  it("every step is reachable from draft, except failed (reached by fail)", () => {
    const seen = reachable(table, "draft");
    expect([...steps].filter((s) => !seen.has(s))).toEqual(["failed"]);
  });

  it("every non-terminal step can still reach a terminal one (no dead ends)", () => {
    for (const s of steps) {
      if (terminal.includes(s) || s === "failed") continue;
      const ends = [...reachable(table, s)].filter((n) => terminal.includes(n));
      expect(ends, `${s} has no way to finish`).not.toHaveLength(0);
    }
  });

  it("terminal steps only lead to other terminal steps", () => {
    for (const s of terminal) {
      for (const n of Object.values(table[s] ?? {})) expect(terminal).toContain(n);
    }
  });
});

describe("fail and retry from every step", () => {
  it.each(OUT_STEPS.filter((s) => s !== "failed"))("bridge out at %s", (step) => {
    const t = outAt(step);
    if (isTerminal(t)) {
      expect(() => applyEvent(t, "fail", 99)).toThrow(InvalidTransition);
      return;
    }
    const failed = applyEvent(t, "fail", 99, { error: "boom" });
    expect(failed).toMatchObject({ step: "failed", resumeStep: step, error: "boom" });
    expect(() => applyEvent(failed, "fail", 100)).toThrow(InvalidTransition);
    const back = applyEvent(failed, "retry", 100);
    expect(back.step).toBe(step);
    expect(back).not.toHaveProperty("error");
    expect(back).not.toHaveProperty("resumeStep");
    expect(back.history.map((h) => h.event).slice(-2)).toEqual(["fail", "retry"]);
  });

  it.each(IN_STEPS.filter((s) => s !== "failed"))("bridge in at %s", (step) => {
    const t = inAt(step);
    if (isTerminal(t)) {
      expect(() => applyEvent(t, "fail", 99)).toThrow(InvalidTransition);
      return;
    }
    const failed = applyEvent(t, "fail", 99, { error: "boom" });
    expect(failed).toMatchObject({ step: "failed", resumeStep: step });
    expect(applyEvent(failed, "retry", 100).step).toBe(step);
  });

  it("retry is refused anywhere but failed", () => {
    for (const s of OUT_STEPS.filter((x) => x !== "failed")) {
      expect(() => applyEvent(outAt(s), "retry", 99)).toThrow(InvalidTransition);
    }
  });
});

describe("refund paths", () => {
  it("a refunded bridge out needs a sweep, then ends swept", () => {
    const t = outAt("refunded");
    expect(isTerminal(t)).toBe(true);
    expect(needsSweep(t)).toBe(true);
    const swept = applyEvent(t, "swept", 50, { facts: { sweepTx: "0x1", sweepRecipient: "0x2" } });
    expect(swept.step).toBe("swept");
    expect(needsSweep(swept)).toBe(false);
  });

  it("a failed bridge in with a note in the pool offers no sweep: the note must stay tracked", () => {
    const failed = (facts: Record<string, string>) => {
      const t = applyEvent(inAt("in_pool"), "fail", 60, { error: "x" });
      return { ...t, facts: { ...t.facts, oneTimeBscAddress: "0x1", ...facts } };
    };
    expect(needsSweep(failed({}))).toBe(true);
    expect(needsSweep(failed({ depositTx: "0x2" }))).toBe(false);
    expect(needsSweep(failed({ noteCommitment: "0x3" }))).toBe(false);
  });

  it("a cancelled pay link ends, and BNB sent to it anyway can be swept", () => {
    const t = applyEvent(inAt("requested"), "link_cancelled", 50);
    expect(t.step).toBe("cancelled");
    expect(isTerminal(t)).toBe(true);
    expect(needsSweep(t)).toBe(true);
    expect(applyEvent(t, "swept", 60).step).toBe("swept");
  });

  it("a ragequit bridge in needs a sweep; a ragequit bridge out does not", () => {
    expect(needsSweep(inAt("exited"))).toBe(true);
    expect(needsSweep(outAt("exited"))).toBe(false); // ragequit pays the user's own wallet
    expect(applyEvent(inAt("exited"), "swept", 50).step).toBe("swept");
    expect(() => applyEvent(outAt("exited"), "swept", 50)).toThrow(InvalidTransition);
  });

  it("a bridge in refund needs no sweep: 1Click returns ZEC to the shielded address", () => {
    expect(needsSweep(inAt("refunded"))).toBe(false);
  });

  it("a sweep in flight still needs sweeping until it is confirmed", () => {
    const t = outAt("refunded");
    expect(needsSweep({ ...t, facts: { ...t.facts, sweepTx: "0xabc" } })).toBe(true);
  });

  it("a failed swap whose forward went out is not swept while 1Click may still refund", () => {
    const before = applyEvent(outAt("swapping"), "fail", 50, {
      facts: { oneTimeBscAddress: "0x1" },
      error: "status unreadable",
    });
    expect(needsSweep(before)).toBe(true);
    const after = applyEvent(outAt("swapping"), "fail", 50, {
      facts: { oneTimeBscAddress: "0x1", forwardTx: "0xf" },
      error: "status unreadable",
    });
    expect(needsSweep(after)).toBe(false);
  });

  it("a failure after the one-time address exists can be swept", () => {
    const early = applyEvent(outAt("gated"), "fail", 50, { error: "x" });
    expect(needsSweep(early)).toBe(false); // no one-time address yet
    // The withdrawal to the one-time address landed: the pool holds nothing of the note.
    const withdrawing = applyEvent(outAt("withdrawing"), "fail", 50, {
      facts: { oneTimeBscAddress: "0x1", withdrawTx: "0xw" },
      error: "late withdrawal",
    });
    expect(needsSweep(withdrawing)).toBe(true);
    const swept = applyEvent(withdrawing, "swept", 60);
    expect(swept.step).toBe("swept");
    // Over: no error or step to resume is left behind.
    expect(swept.error).toBeUndefined();
    expect(swept.resumeStep).toBeUndefined();
    const inFailed = applyEvent(inAt("received"), "fail", 50, {
      facts: { oneTimeBscAddress: "0x1" },
      error: "deposit reverted",
    });
    expect(needsSweep(inFailed)).toBe(true);
    expect(applyEvent(inFailed, "swept", 60).step).toBe("swept");
  });

  it("a bridge out that failed before its swap is not swept while its note may be in the pool", () => {
    for (const step of ["quoting", "withdrawing", "gated", "splitting"] as const) {
      const failed = applyEvent(outAt(step), "fail", 50, {
        facts: { oneTimeBscAddress: "0x1" },
        error: "x",
      });
      // Sweeping ends the transfer; the withdrawal or take-back of the note would be lost.
      expect(needsSweep(failed)).toBe(false);
    }
    // Found spent: what it paid is on the one-time address, so it can be recovered.
    const spent = applyEvent(outAt("quoting"), "fail", 50, {
      facts: { oneTimeBscAddress: "0x1", noteSpent: true },
      error: "already spent",
    });
    expect(needsSweep(spent)).toBe(true);
  });

  it("a recovery in flight blocks Try again and the automatic retry", () => {
    const failed = applyEvent(outAt("gated"), "fail", 50, {
      facts: { oneTimeBscAddress: "0x1", sweepTx: "0xs" },
      error: "x",
    });
    expect(() => retryTransfer(failed)).toThrow(/recovery/);
    expect(canAutoRetry(failed)).toBe(false);
    const clear = applyEvent(outAt("gated"), "fail", 50, { error: "x" });
    expect(canAutoRetry(clear)).toBe(true);
  });

  it("a failure while ZEC is held privately is not swept, so the held ZEC isn't lost track of", () => {
    for (const step of ["holding", "paying_out"] as const) {
      const failed = applyEvent(outAt(step), "fail", 50, {
        facts: { oneTimeBscAddress: "0x1" },
        error: "x",
      });
      expect(failed.resumeStep).toBe(step);
      expect(needsSweep(failed)).toBe(false);
    }
  });

  it("removes facts named in unset", () => {
    const t = applyEvent(outAt("gated"), "gate_passed", 50, {
      facts: { lowQuoteOut: "1", lowQuoteIn: "2" },
    });
    const n = applyEvent(t, "quote_expired", 60, { unset: ["lowQuoteOut", "lowQuoteIn"] });
    expect(n.facts.lowQuoteOut).toBeUndefined();
    expect(n.facts.lowQuoteIn).toBeUndefined();
  });

  it("a bridge-in note exits through exiting to withdrawn, or back to in_pool", () => {
    const t = inAt("in_pool");
    expect(isTerminal(t)).toBe(false);
    const exiting = applyEvent(t, "exit_sent", 50);
    expect(applyEvent(exiting, "exit_failed", 60).step).toBe("in_pool");
    const done = applyEvent(exiting, "exit_confirmed", 60);
    expect(done.step).toBe("withdrawn");
    expect(isTerminal(done)).toBe(true);
  });

  it("an update can't erase a stored fact by passing undefined", () => {
    const t = applyEvent(outAt("gated"), "gate_passed", 50, { facts: { amountIn: "5" } });
    const next = applyEvent(t, "quote_accepted", 60, {
      facts: { amountIn: undefined } as unknown as { amountIn: string },
    });
    expect(next.facts.amountIn).toBe("5");
  });

  it("a held payout that 1Click refunds goes back to holding, not to refunded", () => {
    const t = applyEvent(outAt("paying_out"), "payout_refunded", 50);
    expect(t.step).toBe("holding");
    expect(isTerminal(t)).toBe(false);
  });
});
