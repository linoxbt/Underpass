import { describe, expect, it } from "vitest";
import type { TransferId } from "./bridge";
import {
  applyEvent,
  attention,
  canAutoRetry,
  createTransfer,
  InvalidTransition,
  isTerminal,
  needsSweep,
  nextStep,
  retryTransfer,
  type InTransfer,
  type OutTransfer,
  type Transfer,
  type TransferFacts,
} from "./machine";

const id = "t-1" as TransferId;

function runOut(events: Parameters<typeof applyEvent<OutTransfer>>[1][]): OutTransfer {
  return events.reduce<OutTransfer>(
    (t, e, i) => applyEvent(t, e, 100 + i),
    createTransfer("out", "mainnet", id, 1),
  );
}

describe("bridge out", () => {
  it("walks the happy path to delivered", () => {
    const t = runOut([
      "deposit_sent",
      "deposit_confirmed",
      "asp_approved",
      "gate_passed",
      "quote_accepted",
      "withdraw_confirmed",
      "swap_succeeded",
    ]);
    expect(t.step).toBe("delivered");
    expect(isTerminal(t)).toBe(true);
    expect(t.history.map((h) => h.step)).toEqual([
      "draft",
      "depositing",
      "awaiting_asp",
      "gated",
      "quoting",
      "withdrawing",
      "swapping",
      "delivered",
    ]);
  });

  it("routes through the private-shard hold", () => {
    const t = runOut([
      "deposit_sent",
      "deposit_confirmed",
      "asp_approved",
      "gate_passed",
      "quote_accepted",
      "withdraw_confirmed",
      "swap_to_hold",
      "payout_sent",
      "payout_refunded",
      "payout_sent",
      "payout_succeeded",
    ]);
    expect(t.step).toBe("delivered");
  });

  it("exits through ragequit when the ASP rejects", () => {
    const t = runOut([
      "deposit_sent",
      "deposit_confirmed",
      "asp_rejected",
      "ragequit_sent",
      "ragequit_confirmed",
    ]);
    expect(t.step).toBe("exited");
  });

  it("returns to the gate when a quote expires or a withdrawal fails", () => {
    const base = runOut(["deposit_sent", "deposit_confirmed", "asp_approved", "gate_passed"]);
    expect(applyEvent(base, "quote_expired", 9).step).toBe("gated");
    const withdrawing = applyEvent(base, "quote_accepted", 9);
    expect(applyEvent(withdrawing, "withdraw_failed", 10).step).toBe("gated");
  });

  it("ends refunded when 1Click refunds the swap", () => {
    const t = runOut([
      "deposit_sent",
      "deposit_confirmed",
      "asp_approved",
      "gate_passed",
      "quote_accepted",
      "withdraw_confirmed",
      "swap_refunded",
    ]);
    expect(t.step).toBe("refunded");
  });

  it("rejects events that don't apply to the step", () => {
    const t = createTransfer("out", "mainnet", id, 1);
    expect(() => applyEvent(t, "swap_succeeded", 2)).toThrow(InvalidTransition);
    expect(() => nextStep("out", "delivered", "deposit_sent")).toThrow(/delivered/);
  });

  it("fails and retries from the step it failed in", () => {
    const t = runOut(["deposit_sent"]);
    const failed = applyEvent(t, "fail", 5, { error: "RPC down" });
    expect(failed.step).toBe("failed");
    expect(failed.error).toBe("RPC down");
    expect(failed.resumeStep).toBe("depositing");
    const back = applyEvent(failed, "retry", 6);
    expect(back.step).toBe("depositing");
    expect(back.error).toBeUndefined();
    expect(back.resumeStep).toBeUndefined();
  });

  it("can't fail a finished transfer or retry one that isn't failed", () => {
    const done = runOut([
      "deposit_sent",
      "deposit_confirmed",
      "asp_rejected",
      "ragequit_sent",
      "ragequit_confirmed",
    ]);
    expect(() => applyEvent(done, "fail", 9)).toThrow(InvalidTransition);
    expect(() => applyEvent(runOut([]), "retry", 9)).toThrow(InvalidTransition);
  });

  it("merges facts and never mutates the input", () => {
    const t = createTransfer("out", "mainnet", id, 1, { amountIn: "1" });
    const next = applyEvent(t, "deposit_sent", 2, { facts: { depositTx: "0xabc" } });
    expect(next.facts).toEqual({ amountIn: "1", depositTx: "0xabc" });
    expect(t.step).toBe("draft");
    expect(t.history).toHaveLength(1);
  });
});

describe("bridge in", () => {
  it("walks the happy path into the pool", () => {
    const events = [
      "quote_accepted",
      "zec_sent",
      "swap_succeeded",
      "deposit_sent",
      "deposit_confirmed",
      "asp_approved",
    ] as const;
    const t = events.reduce<InTransfer>(
      (acc, e, i) => applyEvent(acc, e, 10 + i),
      createTransfer("in", "mainnet", id, 1),
    );
    expect(t.step).toBe("in_pool");
    // The note still has to leave the pool through a private exit.
    expect(isTerminal(t)).toBe(false);
  });

  it("goes back to draft when the deposit address expires unfunded", () => {
    const t = applyEvent(createTransfer("in", "mainnet", id, 1), "quote_accepted", 2);
    expect(applyEvent(t, "quote_expired", 3).step).toBe("draft");
  });
});

describe("canAutoRetry", () => {
  const base: OutTransfer = createTransfer("out", "mainnet", "t-retry" as TransferId, 1);
  it("resumes a failure in a step that only reads", () => {
    for (const s of ["awaiting_asp", "gated"] as const) {
      expect(canAutoRetry({ ...base, step: "failed", resumeStep: s })).toBe(true);
    }
  });
  it("leaves other failures and live steps to the user", () => {
    expect(canAutoRetry({ ...base, step: "failed", resumeStep: "swapping" })).toBe(false);
    expect(canAutoRetry({ ...base, step: "failed" })).toBe(false);
    expect(canAutoRetry({ ...base, step: "awaiting_asp" })).toBe(false);
  });
});

describe("retryTransfer", () => {
  it("gives a held bridge in a fresh set of payout attempts", () => {
    let t: InTransfer = createTransfer("in", "mainnet", id, 1);
    for (const e of ["quote_accepted", "zec_sent", "swap_to_hold"] as const) {
      t = applyEvent(t, e, 2);
    }
    t = { ...t, facts: { ...t.facts, payoutAttempts: 3 } };
    const failed = applyEvent(t, "fail", 3, { error: "release refused" });
    const back = retryTransfer(failed, 4);
    expect(back.step).toBe("holding");
    expect(back.facts.payoutAttempts).toBeUndefined();
  });

  it("gives a group's leftover return a fresh set of attempts", () => {
    let t: InTransfer = createTransfer("in", "mainnet", id, 1);
    for (const e of ["quote_accepted", "zec_sent", "group_funded"] as const) {
      t = applyEvent(t, e, 2);
    }
    t = {
      ...t,
      facts: {
        ...t.facts,
        group: [{ to: "0xabc", amount: "1", status: "paid", attempts: 1 }],
        groupRestAttempts: 2,
        groupRest: { amount: "900000", depositAddress: "d", status: "sent", attempts: 2 },
      },
    };
    const failed = applyEvent(t, "fail", 3, { error: "return refunded 3 times" });
    const back = retryTransfer(failed, 4);
    expect(back.step).toBe("paying_group");
    expect(back.facts.groupRestAttempts).toBeUndefined();
    expect(back.facts.groupRest?.attempts).toBeUndefined();
    // The return is still tracked, so a refund is seen before it is quoted again.
    expect(back.facts.groupRest?.depositAddress).toBe("d");
    expect(back.facts.group?.[0]?.attempts).toBeUndefined();
  });

  it("leaves other facts alone when the retry is not into a held payout", () => {
    let t = createTransfer("out", "mainnet", id, 1);
    t = applyEvent(t, "deposit_sent", 2);
    t = { ...t, facts: { ...t.facts, payoutAttempts: 2 } };
    const back = retryTransfer(applyEvent(t, "fail", 3, { error: "x" }), 4);
    expect(back.step).toBe("depositing");
    expect(back.facts.payoutAttempts).toBe(2);
  });
});

describe("attention", () => {
  const at = (t: Transfer, step: string, facts: TransferFacts = {}, resume?: string) =>
    ({ ...t, step, resumeStep: resume, facts: { ...t.facts, ...facts } }) as unknown as Transfer;
  const out = createTransfer("out", "mainnet", id, 1);
  const inn = createTransfer("in", "mainnet", id, 1);

  it("marks a note in the pool as needing the user unless it delivers itself", () => {
    expect(attention(at(inn, "in_pool"))).toBe("action");
    expect(attention(at(inn, "in_pool", { deliverTo: "0xabc" }))).toBe("moving");
  });

  it("marks a refund or exit with funds left on the one-time address as needing the user", () => {
    expect(attention(at(out, "refunded"))).toBe("action");
    expect(attention(at(inn, "exited"))).toBe("action");
    expect(attention(at(out, "swept"))).toBe("done");
  });

  it("tells finished, moving and failed transfers apart", () => {
    expect(attention(at(out, "delivered"))).toBe("done");
    expect(attention(at(out, "gated"))).toBe("moving");
    expect(attention(at(out, "failed", {}, "quoting"))).toBe("action");
    expect(attention(at(out, "rejected"))).toBe("action");
  });
});

describe("needsSweep after 1Click FAILED", () => {
  it("offers the sweep once 1Click says the forwarded swap failed", () => {
    const base = {
      ...createTransfer("out", "mainnet", id, 1, {
        oneTimeBscAddress: "0x1",
        forwardTx: "0xf",
      }),
      step: "failed" as const,
      resumeStep: "swapping" as const,
    };
    expect(needsSweep(base)).toBe(false);
    expect(needsSweep({ ...base, facts: { ...base.facts, oneClickFailed: true } })).toBe(true);
  });
});

describe("needsSweep after a reverted pool deposit", () => {
  it("offers to recover the BNB, since the revert made no note", () => {
    const t = createTransfer("in", "mainnet", "t-rev" as TransferId, 1);
    const failed = {
      ...t,
      step: "failed",
      resumeStep: "depositing",
      facts: {
        ...t.facts,
        oneTimeBscAddress: "0x00000000000000000000000000000000000000bb",
        depositTx: "0x01",
      },
    } as Transfer;
    expect(needsSweep(failed)).toBe(false);
    expect(needsSweep({ ...failed, facts: { ...failed.facts, depositReverted: true } })).toBe(true);
    // A note in the pool always keeps the transfer, whatever the deposit's record says.
    expect(
      needsSweep({
        ...failed,
        facts: { ...failed.facts, depositReverted: true, noteCommitment: "0x02" },
      }),
    ).toBe(false);
  });
});
