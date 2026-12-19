"use client";

import { ANONYMITY_GATE_DEFAULTS, STEP_LABELS, type Transfer } from "@underpass/core";

const OUT_BASE = ["depositing", "awaiting_asp", "gated", "quoting", "withdrawing", "swapping"];
const IN_BASE = ["funding", "swapping", "received", "depositing", "awaiting_asp", "in_pool"];
const FINAL = new Set(["delivered", "in_pool", "withdrawn", "exited", "refunded", "swept"]);

const EXPLAIN: Record<string, string> = {
  awaiting_asp: "Usually within an hour; up to 7 days.",
  gated: `${String(ANONYMITY_GATE_DEFAULTS.minLaterDeposits)} later deposits and ${String(
    ANONYMITY_GATE_DEFAULTS.minAgeSeconds / 3600,
  )} h.`,
};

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
  const base = out ? [...OUT_BASE] : [...IN_BASE];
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
        const finalDone = current && FINAL.has(s) && t.step !== "failed";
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
              {current && (
                <p className="mt-1 text-sm leading-relaxed text-dim">{detail ?? EXPLAIN[s]}</p>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

export function StepBadge({ t }: { t: Transfer }) {
  const tone =
    t.step === "delivered" || t.step === "in_pool" || t.step === "withdrawn"
      ? "text-shield-light border-shield/60"
      : t.step === "failed" || t.step === "rejected"
        ? "text-bad border-bad/50"
        : t.step === "refunded" || t.step === "exited" || t.step === "swept"
          ? "text-dim border-line-strong"
          : "text-ember-light border-ember/50";
  return (
    <span
      className={`inline-flex rounded-full border px-2.5 py-0.5 font-mono text-[0.68rem] tracking-wider uppercase ${tone}`}
    >
      {STEP_LABELS[t.step]}
    </span>
  );
}

/** The transfer's route as a row of segments, filled up to the current step. */
export function StageBar({ t }: { t: Transfer }) {
  const path = pathFor(t);
  const idx = path.indexOf(effectiveStep(t));
  const done = FINAL.has(t.step);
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
