"use client";

import { ANONYMITY_GATE_DEFAULTS as WAIT } from "@underpass/core";
import { useLandingStats, type Live } from "./pool-stats";

const show = <T,>(v: Live<T>, f: (x: T) => string) =>
  v.state === "ok" ? f(v.value) : v.state === "loading" ? "…" : "—";
const note = (v: Live<unknown>) =>
  v.state === "ok" ? "live" : v.state === "loading" ? "loading" : "unavailable";

/** The pool's live counts and the relayer's fee, and the least a deposit waits. */
export function LiveStats() {
  const { pool, fee } = useLandingStats();
  const stats = [
    ["Deposits", show(pool, (s) => String(s.total)), note(pool)],
    ["30 days", show(pool, (s) => String(s.month)), note(pool)],
    [
      "Wait",
      `${String(WAIT.minAgeSeconds / 3600)}h+`,
      `${String(WAIT.minLaterDeposits)} later deposits`,
    ],
    ["Fee", show(fee, (f) => f), note(fee)],
  ] as const;
  return (
    <dl className="mt-12 grid grid-cols-2 border-y border-line md:grid-cols-4">
      {stats.map(([k, v, s], i) => (
        <div
          key={k}
          className={`border-line py-6 ${i % 2 ? "border-l pl-6" : "pr-6"} ${i > 1 ? "max-md:border-t" : ""} ${i > 0 ? "md:border-l md:pl-6" : ""}`}
        >
          <dt className="text-xs text-dim">{k}</dt>
          <dd className="num mt-1 text-3xl font-medium tracking-tight">{v}</dd>
          <dd className="mt-1 text-xs text-faint">{s}</dd>
        </div>
      ))}
    </dl>
  );
}
