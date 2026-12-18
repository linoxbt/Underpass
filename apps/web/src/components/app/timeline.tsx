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
  depositing: "Your wallet deposits into the Privacy Pools contract. This step is public.",
  awaiting_asp:
    "The pool's compliance gate (ASP) reviews the deposit, usually within hours, up to 7 days.",
  gated: "Underpass waits for later deposits and 24 hours, so your withdrawal hides among them.",
  quoting: "A one-time address is made and 1Click quotes the swap for what will arrive there.",
  withdrawing: "The relayer withdraws to the one-time address. Your wallet signs nothing on-chain.",
  swapping: "NEAR Intents swaps with confidentiality on and pays out to Zcash.",
  delivered: "ZEC has been sent to your shielded address.",
  funding: "Send the quoted ZEC from NoirWallet's shielded balance.",
  received: "BNB has arrived at a one-time address that only this browser controls.",
  in_pool: "Your BNB is a private note in the pool. Exit it to any address, any time.",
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
