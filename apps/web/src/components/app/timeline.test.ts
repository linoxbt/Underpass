import {
  applyEvent,
  createTransfer,
  newTransferId,
  type InEvent,
  type OutEvent,
  type Transfer,
} from "@underpass/core";
import { describe, expect, it } from "vitest";
import { pathFor } from "./timeline";

const walk = <T extends Transfer>(t: T, events: string[]): T =>
  events.reduce((x, e) => applyEvent(x as never, e as never, 1) as T, t);
const out = (events: OutEvent[], facts = {}) =>
  walk(createTransfer("out", "mainnet", newTransferId(), 0, facts), events);
const inn = (events: InEvent[]) =>
  walk(createTransfer("in", "mainnet", newTransferId(), 0, {}), events);

describe("pathFor", () => {
  it("puts every step a transfer can be in on its timeline", () => {
    const cases: Transfer[] = [
      out([]),
      out(["deposit_sent"]),
      out(["deposit_sent", "deposit_confirmed", "asp_rejected"]),
      out(["deposit_sent", "deposit_confirmed", "asp_rejected", "ragequit_sent"]),
      out([
        "deposit_sent",
        "deposit_confirmed",
        "asp_rejected",
        "ragequit_sent",
        "ragequit_confirmed",
      ]),
      out(
        [
          "deposit_sent",
          "deposit_confirmed",
          "asp_approved",
          "gate_passed",
          "quote_accepted",
          "withdraw_confirmed",
          "swap_to_hold",
        ],
        { holdRequested: true },
      ),
      out([
        "deposit_sent",
        "deposit_confirmed",
        "asp_approved",
        "gate_passed",
        "quote_accepted",
        "withdraw_confirmed",
        "swap_refunded",
      ]),
      out([
        "deposit_sent",
        "deposit_confirmed",
        "asp_approved",
        "gate_passed",
        "quote_accepted",
        "withdraw_confirmed",
        "swap_refunded",
        "swept",
      ]),
      inn([
        "quote_accepted",
        "zec_sent",
        "swap_succeeded",
        "deposit_sent",
        "deposit_confirmed",
        "asp_approved",
        "exit_sent",
      ]),
      inn([
        "quote_accepted",
        "zec_sent",
        "swap_succeeded",
        "deposit_sent",
        "deposit_confirmed",
        "asp_approved",
        "exit_sent",
        "exit_confirmed",
      ]),
      inn(["quote_accepted", "zec_sent", "swap_refunded"]),
    ];
    for (const t of cases) expect(pathFor(t)).toContain(t.step);
  });

  it("puts a failed transfer at the step it failed in", () => {
    const t = out(["deposit_sent", "deposit_confirmed", "asp_approved", "gate_passed", "fail"]);
    expect(t.step).toBe("failed");
    expect(pathFor(t)).toContain(t.resumeStep);
  });
});
