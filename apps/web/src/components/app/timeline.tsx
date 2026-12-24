"use client";

import {
  ANONYMITY_GATE_DEFAULTS,
  attention,
  RELEASE_DELAY,
  SPLIT_GAP,
  STEP_LABELS,
  type Transfer,
} from "@underpass/core";
import { useEffect, useState } from "react";
import { between } from "@/lib/format";
import { useSession } from "@/lib/session";
import { groupAttention, partsOf } from "@/lib/split-view";

const OUT_BASE = ["depositing", "awaiting_asp", "gated", "quoting", "withdrawing", "swapping"];
const IN_BASE = ["funding", "swapping", "received", "depositing", "awaiting_asp", "in_pool"];
// A pay link: the payer's device quotes and pays the swap, so this side starts at the link.
const IN_LINK_BASE = ["requested", "received", "depositing", "awaiting_asp", "in_pool"];

const EXPLAIN: Record<string, string> = {
  awaiting_asp: "Often hours; can take up to 7 days.",
  gated: `Pays out after ${String(ANONYMITY_GATE_DEFAULTS.minLaterDeposits)} more deposits and ${String(
    ANONYMITY_GATE_DEFAULTS.minAgeSeconds / 3600,
  )} h, then a random ${between(RELEASE_DELAY.minSeconds, RELEASE_DELAY.maxSeconds)}, so it hides in a crowd.`,
  funding: "Send the ZEC below.",
  paying_group: "One payment at a time, each from NEAR's private shard.",
  pocket: "Nothing leaves until you spend it.",
  requested: "Share the link. It moves on once the payer's ZEC lands here as BNB.",
  swapping: "Usually a few minutes.",
  quoting: "A moment.",
  splitting: `Each part leaves at its own random time, ${between(SPLIT_GAP.minMs / 1000, SPLIT_GAP.maxMs / 1000, " to ")} apart.`,
  withdrawing: "The relayer pays the gas; usually under a minute.",
  exiting: "The relayer pays the gas; usually under a minute.",
};

/** Steps worth a "so far" clock: the ones a user waits on. */
const WAITS = new Set([
  "awaiting_asp",
  "gated",
  "requested",
  "funding",
  "swapping",
  "holding",
  "paying_out",
  "paying_group",
  "pocket",
]);

/** How long the transfer has been at `step`, from its history. */
export function timeAtStep(t: Transfer, step: string, now = Date.now()): number | null {
  for (let i = t.history.length - 1; i >= 0; i--) {
    const h = t.history[i];
    if (h && h.step === step) return Math.max(0, now - h.at);
  }
  return null;
}

function soFar(ms: number): string {
  const s = Math.round(ms / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${String(Math.round(s / 60))} min so far`;
  if (s < 86_400 * 2) return `${String(Math.round(s / 3600))} h so far`;
  return `${String(Math.round(s / 86_400))} days so far`;
}

/** Where the transfer actually is (a failed one sits at the step it failed in). */
function effectiveStep(t: Transfer): string {
  if (t.step === "failed") return t.resumeStep ?? "failed";
  return t.step;
}

/**
 * The route this transfer took or is taking: the happy path, a hold, or a side path (a
 * rejected deposit, a refund, a sweep), so the current step is always on the timeline.
 */
export function pathFor(t: Transfer): string[] {
  const at = effectiveStep(t);
  const steps = new Set<string>([...t.history.map((h): string => h.step), at]);
  const has = (s: string) => steps.has(s);
  const out = t.direction === "out";
  // A part of a split starts where its parent left off: at the quote for its withdrawal.
  if (out && t.facts.splitOf) {
    const part = ["quoting", "withdrawing", "swapping"];
    if (t.facts.holdRequested || has("holding") || has("paying_out")) {
      part.push("holding", "paying_out");
    }
    if (has("refunded")) return [...part, "refunded", ...(has("swept") ? ["swept"] : [])];
    return has("swept") ? [...part.filter((s) => steps.has(s)), "swept"] : [...part, "delivered"];
  }
  // A split withdrawal: the parent's own route ends once every part has left the pool.
  if (out && t.facts.splitParts && !has("rejected") && !has("ragequitting") && !has("exiting")) {
    const upTo = OUT_BASE.slice(0, OUT_BASE.indexOf("gated") + 1);
    return [...(at === "draft" ? ["draft"] : []), ...upTo, "splitting", "split"];
  }
  // Pay a group: one payment in, everyone paid from the private shard, nothing on BNB Chain.
  if (!out && t.facts.group) {
    const g = ["funding", "swapping", t.facts.pocket ? "pocket" : "paying_group"];
    if (has("refunded")) return [...g.filter((s) => steps.has(s)), "refunded"];
    return [...(at === "draft" ? ["draft"] : []), ...g, "paid"];
  }
  const base = out ? [...OUT_BASE] : t.facts.payLink ? [...IN_LINK_BASE] : [...IN_BASE];
  if (t.facts.holdRequested || has("holding") || has("paying_out")) {
    if (out) base.push("holding", "paying_out");
    // Bridge in holds the ZEC between the swap in and the BNB's arrival.
    else base.splice(base.indexOf("swapping") + 1, 0, "holding", "paying_out");
  }

  // Taken back with a ragequit: after a rejection, or because the user stopped waiting.
  if (has("rejected") || has("ragequitting")) {
    const waited = ["in_pool", "gated", "awaiting_asp"].find((s) => has(s) && base.includes(s));
    const upTo = base.slice(0, base.indexOf(waited ?? "awaiting_asp") + 1);
    return [
      ...upTo,
      ...(has("rejected") ? ["rejected"] : []),
      "ragequitting",
      "exited",
      ...(has("swept") ? ["swept"] : []),
    ];
  }
  // A bridge out the user stopped, withdrawing the BNB privately to a wallet.
  if (out && (has("exiting") || has("withdrawn"))) {
    return [...base.slice(0, base.indexOf("gated") + 1), "exiting", "withdrawn"];
  }
  if (has("refunded")) {
    const last = has("paying_out") ? "paying_out" : "swapping";
    const upTo = base.slice(0, base.indexOf(last) + 1);
    return [...upTo, "refunded", ...(has("swept") ? ["swept"] : [])];
  }
  if (out) {
    // Every transfer starts as a draft; show that step only while it is still there.
    const path = [...(at === "draft" ? ["draft"] : []), ...base, "delivered"];
    return has("swept") ? [...path.filter((s) => steps.has(s)), "swept"] : path;
  }
  const inBase = at === "draft" ? ["draft", ...base] : base;
  const exits = has("exiting") || has("withdrawn") || Boolean(t.facts.deliverTo);
  const path = exits ? [...inBase, "exiting", "withdrawn"] : inBase;
  return has("swept") ? [...path.filter((s) => steps.has(s)), "swept"] : path;
}

/** The transfer's route with the current step highlighted. */
export function Timeline({ t, detail }: { t: Transfer; detail?: string | undefined }) {
  const path = pathFor(t);
  const at = effectiveStep(t);
  const idx = path.indexOf(at);
  const offPath = idx === -1;
  return (
    <ol className="relative" aria-label="Transfer progress">
      {path.map((s, i) => {
        const done = !offPath && i < idx;
        const current = !offPath && i === idx;
        const finalDone = current && attention(t) === "done";
        return (
          <li
            key={s}
            className="relative flex gap-4 pb-6 last:pb-0"
            aria-current={current ? "step" : undefined}
          >
            {i < path.length - 1 && (
              <span
                className={`absolute top-6 left-[11px] h-[calc(100%-1rem)] w-px ${done ? "bg-shield-light/70" : "bg-line"}`}
              />
            )}
            <span
              className={`relative mt-0.5 grid size-6 shrink-0 place-items-center rounded-full border text-[0.6rem] ${
                done || finalDone
                  ? "border-shield-light bg-shield-light/15 text-shield-light"
                  : current
                    ? t.step === "failed"
                      ? "border-bad text-bad"
                      : "border-ember-light text-ember-light"
                    : "border-line text-faint"
              }`}
            >
              {done || finalDone ? "✓" : String(i + 1)}
              {current && !finalDone && t.step !== "failed" && (
                <span className="absolute inset-0 animate-ping rounded-full border border-ember-light/50" />
              )}
            </span>
            <div className="min-w-0">
              <p
                className={`font-display tracking-tight ${current ? "text-fg" : done ? "text-dim" : "text-faint"}`}
              >
                {STEP_LABELS[s as keyof typeof STEP_LABELS]}
              </p>
              {current && (detail ?? EXPLAIN[s]) && (
                <p className="mt-1 text-sm leading-relaxed text-dim">{detail ?? EXPLAIN[s]}</p>
              )}
              {current && !finalDone && t.step !== "failed" && WAITS.has(s) && (
                <StepClock t={t} step={s} />
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/** Time spent at the current step, ticking once a minute. */
function StepClock({ t, step }: { t: Transfer; step: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);
  const ms = timeAtStep(t, step, now);
  if (ms === null) return null;
  return <p className="mt-1 font-mono text-[0.7rem] tracking-wide text-faint">{soFar(ms)}</p>;
}

/** What the user must do at a step that waits for them. */
const ACTION_LABELS: Partial<Record<string, string>> = {
  in_pool: "Ready to withdraw",
  refunded: "Sweep the refund",
  exited: "Sweep the BNB",
  draft: "Not started",
};

export function StepBadge({ t }: { t: Transfer }) {
  const s = useSession();
  const a = groupAttention(t, s.transfers);
  const bad = t.step === "failed" || t.step === "rejected";
  const tone =
    a === "done"
      ? "text-shield-light border-shield/60"
      : bad
        ? "text-bad border-bad/50"
        : a === "action"
          ? "text-fg border-fg/40"
          : "text-ember-light border-ember/50";
  const label =
    t.step === "in_pool" && t.facts.deliverTo
      ? "Delivering"
      : t.step === "split" && a !== "done"
        ? `Paying out ${String(partsOf(t, s.transfers).length)} parts`
        : a === "action"
          ? (ACTION_LABELS[t.step] ?? STEP_LABELS[t.step])
          : STEP_LABELS[t.step];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[0.68rem] tracking-wider uppercase ${tone}`}
    >
      {a === "action" && !bad && (
        <span aria-hidden className="size-1.5 rounded-full bg-ember-light" />
      )}
      {label}
    </span>
  );
}

/** The transfer's route as a row of segments, filled up to the current step. */
export function StageBar({ t }: { t: Transfer }) {
  const s = useSession();
  const path = pathFor(t);
  const idx = path.indexOf(effectiveStep(t));
  const done = groupAttention(t, s.transfers) === "done";
  const failed = t.step === "failed" || t.step === "rejected";
  return (
    <span
      className="flex gap-1"
      role="img"
      aria-label={`Step ${String(idx + 1)} of ${String(path.length)}`}
    >
      {path.map((step, i) => (
        <span
          key={step}
          className={`h-1 flex-1 rounded-full ${
            done || i < idx
              ? "bg-shield-light/80"
              : i === idx
                ? failed
                  ? "bg-bad/80"
                  : "animate-pulse bg-ember-light"
                : "bg-fg/10"
          }`}
        />
      ))}
    </span>
  );
}
