"use client";

import { ANONYMITY_GATE_DEFAULTS, timingExposure, type TimingRow } from "@underpass/core";
import { useEffect, useState } from "react";
import { Card, ErrorNotice, Notice, SectionHead } from "@/components/app/ui";
import { loadPoolActivity } from "@/lib/asp";
import { duration } from "@/lib/format";
import { network } from "@/lib/network";

const DAYS = 90;
const RULE = "Underpass's wait";
const WINDOWS = [
  { label: "Withdrawn 35 min later", seconds: 35 * 60 },
  { label: "Withdrawn 1 day later", seconds: 86_400 },
];

const pct = (n: number, of: number) => (of ? `${String(Math.round((100 * n) / of))}%` : "—");
const num = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

/**
 * Every BNB deposit of the last 90 days, from the ASP's public snapshot: had its owner withdrawn
 * soon after, how many other deposits would have hidden it? Computed in the browser on each load.
 */
export function TimingSection() {
  const [rows, setRows] = useState<TimingRow[] | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const pools = network.privacyPools;
    if (!pools) return;
    loadPoolActivity().then(
      (a) => {
        const native = pools.nativeAsset.toLowerCase();
        const deps = a.deposits
          // A deposit a ragequit has named hides no one, so it is not counted in between.
          .filter((d) => d.asset.toLowerCase() === native && d.exited !== true)
          .map((d) => ({ timestamp: d.timestamp, value: d.value }));
        setErr(null);
        setRows(
          timingExposure(
            deps,
            Math.floor(Date.now() / 1000),
            WINDOWS,
            { label: RULE, ...ANONYMITY_GATE_DEFAULTS },
            DAYS * 86_400,
          ),
        );
      },
      (e: unknown) => setErr(e ?? new Error("The pool data didn't load.")),
    );
  }, [attempt]);

  return (
    <>
      <SectionHead id="timing" title="When you withdraw matters" />
      <p className="mb-6 max-w-2xl text-dim">
        Every BNB deposit into the pool in the last {DAYS} days, read from the ASP&apos;s public
        snapshot. Had its owner withdrawn this long after, how many other deposits came in between?
        With none, timing alone pairs the withdrawal with its deposit.
      </p>
      {!network.privacyPools ? (
        <Notice tone="warn">{network.unavailable.privacyPools}</Notice>
      ) : err ? (
        <ErrorNotice
          error={err}
          onRetry={() => {
            setErr(null);
            setAttempt((n) => n + 1);
          }}
        />
      ) : (
        <div className="grid gap-6 md:grid-cols-3" data-testid="timing">
          {[...WINDOWS.map((w) => w.label), RULE].map((label) => {
            const row = rows?.find((x) => x.label === label) ?? null;
            const r = { label };
            const rule = r.label === RULE;
            return (
              <Card key={r.label} className={rule ? "border-ember/50" : ""}>
                <p className="font-mono text-[0.7rem] tracking-wider text-faint uppercase">
                  {r.label}
                </p>
                <p className="mt-3 font-display text-4xl tracking-[-0.02em]">
                  {row ? pct(row.alone, row.considered) : "…"}
                </p>
                <p className="mt-1 text-sm text-dim">paired by timing alone</p>
                <dl className="mt-4 grid gap-1.5 text-sm">
                  <div className="flex justify-between gap-3">
                    <dt className="text-dim">Other deposits in between</dt>
                    <dd className="font-mono">{row ? `median ${num(row.median)}` : "…"}</dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-dim">Of the same size</dt>
                    <dd className="font-mono">{row ? `median ${num(row.medianSameSize)}` : "…"}</dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-dim">Deposits measured</dt>
                    <dd className="font-mono">{row ? row.considered : "…"}</dd>
                  </div>
                  {rule && (
                    <div className="flex justify-between gap-3">
                      <dt className="text-dim">The cost: median wait</dt>
                      <dd className="font-mono">
                        {row?.medianWaitSeconds !== undefined
                          ? duration(row.medianWaitSeconds)
                          : "…"}
                      </dd>
                    </div>
                  )}
                </dl>
                {rule && (
                  <p className="mt-4 text-sm text-dim">
                    At least {ANONYMITY_GATE_DEFAULTS.minLaterDeposits} later deposits and{" "}
                    {ANONYMITY_GATE_DEFAULTS.minAgeSeconds / 3600} hours before a withdrawal, every
                    time.
                  </p>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </>
  );
}
