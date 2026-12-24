"use client";

import { commonestSize, crowdFor, RARE_SIZE, waitFor, type PoolSizes } from "@underpass/core";
import { duration, fmtBnb } from "@/lib/format";

/** Amounts offered as one tap, in wei: the sizes people most often deposit. */
export const BNB_PRESETS = [2n, 5n, 10n, 50n].map((n) => n * 10n ** 16n);
const label = (wei: bigint) => fmtBnb(wei, 2).replace(" BNB", "");

/**
 * Preset amounts, each with how many open deposits are exactly that size. The counts come with
 * the page's pool numbers, so picking or typing an amount sends nothing.
 */
export function AmountPresets({
  sizes,
  wei,
  onPick,
}: {
  sizes: PoolSizes | null | undefined;
  wei: bigint | null;
  onPick: (amount: string) => void;
}) {
  return (
    <div role="group" aria-label="Common amounts" className="mt-3 flex flex-wrap gap-1.5">
      {BNB_PRESETS.map((v) => {
        const same = sizes ? crowdFor(sizes, v).same : null;
        return (
          <button
            key={v.toString()}
            type="button"
            aria-pressed={wei === v}
            aria-label={`${label(v)} BNB${same === null ? "" : `, ${String(same)} open deposits the same size`}`}
            onClick={() => onPick(label(v))}
            className={`rounded-full border px-2.5 py-1 font-mono text-[0.7rem] transition-colors ${wei === v ? "border-line-strong text-fg" : "border-line text-faint hover:text-dim"}`}
          >
            {label(v)}
            {same !== null && <span className="ml-1.5 text-faint">{same} alike</span>}
          </button>
        );
      })}
    </div>
  );
}

/** "34 the same size, 78 large enough", for the form's crowd line. */
export function crowdText(sizes: PoolSizes | null | undefined, wei: bigint | null): string {
  if (!sizes || wei === null) return "—";
  const c = crowdFor(sizes, wei);
  return `${String(c.same)} the same size · ${String(c.enough)} large enough`;
}

/** Said when few open deposits share the amount, with the one that hides best to switch to. */
export function RareAmount({
  sizes,
  wei,
  onPick,
}: {
  sizes: PoolSizes | null | undefined;
  wei: bigint | null;
  onPick: (amount: string) => void;
}) {
  if (!sizes || wei === null) return null;
  const { same } = crowdFor(sizes, wei);
  if (same >= RARE_SIZE) return null;
  const best = commonestSize(sizes, BNB_PRESETS);
  const better = best !== null && best !== wei ? crowdFor(sizes, best).same : 0;
  const wait = best === null ? null : waitFor(sizes, best);
  return (
    <p
      data-testid="rare-amount"
      className="mx-3 mt-2 rounded-xl border border-ember/40 bg-ember-deep/60 px-3 py-2 text-xs leading-relaxed text-ember-light"
    >
      {same === 0
        ? `No open deposit is exactly ${fmtBnb(wei, 2)}, so yours stands out.`
        : `Only ${String(same)} open ${same === 1 ? "deposit is" : "deposits are"} exactly ${fmtBnb(wei, 2)}, so yours stands out.`}
      {best !== null && better > same && (
        <>
          {" "}
          <button
            type="button"
            className="underline underline-offset-2 hover:text-fg"
            onClick={() => onPick(label(best))}
          >
            Use {fmtBnb(best, 2)}
          </button>
          {`: ${String(better)} alike${wait === null ? "" : `, ready in ~${duration(wait)}`}.`}
        </>
      )}
    </p>
  );
}
