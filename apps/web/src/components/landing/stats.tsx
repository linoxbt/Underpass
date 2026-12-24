"use client";

import { ANONYMITY_GATE_DEFAULTS as WAIT } from "@underpass/core";
import { usePoolStats, useRelayerFee } from "./pool-stats";

/** The stats row under the hero: live pool counts from the ASP snapshot, the live relayer fee. */
export function Stats() {
  const s = usePoolStats();
  const fee = useRelayerFee();
  const items = [
    { v: s ? String(s.total) : "—", k: "Deposits in the BNB pool", live: true },
    { v: s ? String(s.month) : "—", k: "In the last 30 days", live: true },
    {
      v: `${String(WAIT.minLaterDeposits)} + ${String(WAIT.minAgeSeconds / 3600)}h`,
      k: "Before a note can leave",
      live: false,
    },
    { v: fee, k: "Relayer fee", live: true },
  ];
  return (
    <dl className="grid grid-cols-2 gap-y-10 sm:grid-cols-4">
      {items.map((i) => (
        <div key={i.k} className="text-center">
          <dt className="sr-only">{i.k}</dt>
          <dd className="lp-h text-[2.4rem] font-light tabular-nums sm:text-5xl">{i.v}</dd>
          <dd className="lp-sub mt-2 flex items-center justify-center gap-1.5 text-xs">
            {i.live && <span className="size-1 animate-pulse rounded-full bg-[#ff7a2e]" />}
            {i.k}
          </dd>
        </div>
      ))}
    </dl>
  );
}
