"use client";

import { STEP_LABELS, type Transfer } from "@underpass/core";

const OUT_PATH = [
  "depositing",
  "awaiting_asp",
  "gated",
  "quoting",
  "withdrawing",
  "swapping",
  "delivered",
] as const;
const IN_PATH = [
  "funding",
  "swapping",
  "received",
  "depositing",
  "awaiting_asp",
  "in_pool",
] as const;

const EXPLAIN: Record<string, string> = {
  awaiting_asp: "Up to 7 days.",
  gated: "5 later deposits and 24 h.",
};

/** Happy-path steps with the current one highlighted; side paths are shown as a notice. */
export function Timeline({ t, detail }: { t: Transfer; detail?: string | undefined }) {
  const path: readonly string[] = t.direction === "out" ? OUT_PATH : IN_PATH;
  const at = t.step === "failed" ? (t.resumeStep ?? "") : t.step;
  const idx = path.indexOf(at);
  const offPath = idx === -1;
  return (
    <ol className="relative">
      {path.map((s, i) => {
        const done = !offPath && i < idx;
        const current = !offPath && i === idx;
        const finalDone = current && (s === "delivered" || s === "in_pool");
        return (
          <li key={s} className="relative flex gap-4 pb-6 last:pb-0">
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
    t.step === "delivered" || t.step === "in_pool"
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
