"use client";

import { ANONYMITY_GATE_DEFAULTS as WAIT, RELEASE_DELAY } from "@underpass/core";
import { between } from "@/lib/format";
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
    { v: show(pool, (s) => String(s.total)), k: "Deposits in the BNB pool", live: pool.state },
    { v: show(pool, (s) => String(s.month)), k: "In the last 30 days", live: pool.state },
    {
      v: `${String(WAIT.minLaterDeposits)} + ${String(WAIT.minAgeSeconds / 3600)}h`,
      k: `Before a note can leave, then ${between(RELEASE_DELAY.minSeconds, RELEASE_DELAY.maxSeconds)} more`,
      live: null,
    },
    { v: show(fee, (f) => f), k: "Relayer fee", live: fee.state },
  ];
  return (
    <div>
      <dl className="grid grid-cols-2 gap-y-10 sm:grid-cols-4">
        {items.map((i) => (
          // The label comes first for a screen reader and sits under the number on screen.
          <div key={i.k} className="flex flex-col-reverse text-center">
            <dt className="lp-sub mt-2 flex items-center justify-center gap-1.5 text-xs">
              {i.live === "ok" && (
                <span className="size-1 animate-pulse rounded-full bg-[#ff7a2e]" aria-hidden />
              )}
              {i.k}
            </dt>
            <dd className="lp-h text-[2.4rem] font-light tabular-nums sm:text-5xl">
              {i.v}
              {i.live === "failed" && <span className="sr-only"> (unavailable right now)</span>}
            </dd>
          </div>
        ))}
      </dl>
      {(pool.state === "failed" || fee.state === "failed") && (
        <p className="lp-sub mt-8 text-center text-xs">
          {pool.state === "failed"
            ? "Live pool numbers are unavailable right now. The app shows them before you start."
            : "The app shows the relayer fee before you start."}
        </p>
      )}
    </div>
  );
}
