"use client";

import { ANONYMITY_GATE_DEFAULTS as WAIT } from "@underpass/core";
import { useLandingStats, type Live } from "./pool-stats";

const show = <T,>(v: Live<T>, f: (x: T) => string) => (v.state === "ok" ? f(v.value) : "—");

/**
 * The stats row under the hero: live pool counts and the relayer fee from this site's
 * /api/pool/stats, and the wait from the gate's constants. A value shows the live dot only
 * once it has loaded; one that couldn't be read says so.
 */
export function Stats() {
  const { pool, fee } = useLandingStats();
  const items = [
    { v: show(pool, (s) => String(s.total)), k: "Deposits", live: pool.state },
    { v: show(pool, (s) => String(s.month)), k: "30 days", live: pool.state },
    {
      v: `${String(WAIT.minAgeSeconds / 3600)}h+`,
      k: "Wait",
      live: null,
    },
    { v: show(fee, (f) => f), k: "Fee", live: fee.state },
  ];
  return (
    <div>
      <dl className="grid grid-cols-2 gap-x-6 gap-y-10 sm:grid-cols-4">
        {items.map((i) => (
          // The label comes first for a screen reader and sits under the number on screen.
          <div key={i.k} className="flex flex-col-reverse">
            <dt className="lp-sub mt-2 flex items-start gap-1.5 text-[0.82rem] leading-snug">
              {i.live === "ok" && (
                <span
                  className="mt-[0.4em] size-1.5 shrink-0 animate-pulse rounded-full bg-lime"
                  aria-hidden
                />
              )}
              {i.k}
            </dt>
            <dd className="lp-h text-[3.4rem] tabular-nums sm:text-[4rem]">
              {i.v}
              {i.live === "failed" && <span className="sr-only"> (unavailable)</span>}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
