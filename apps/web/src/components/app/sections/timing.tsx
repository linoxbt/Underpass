"use client";

import {
  ANONYMITY_GATE_DEFAULTS,
  STANDARD_WAIT,
  timingExposure,
  type TimingRow,
} from "@underpass/core";
import { useEffect, useState } from "react";
import { Card, ErrorNotice, Notice, SectionHead } from "@/components/app/ui";
import { loadPoolActivity } from "@/lib/asp";
import { duration } from "@/lib/format";
import { network } from "@/lib/network";

const DAYS = 90;
const RULES = [
  { label: "Standard", ...STANDARD_WAIT },
  { label: "Full", ...ANONYMITY_GATE_DEFAULTS },
];
const WINDOWS = [
  { label: "35 min", seconds: 35 * 60 },
  { label: "1 day", seconds: 86_400 },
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
        const now = Math.floor(Date.now() / 1000);
        setRows(
          RULES.flatMap((r, i) => timingExposure(deps, now, i ? [] : WINDOWS, r, DAYS * 86_400)),
        );
      },
      (e: unknown) => setErr(e ?? new Error("The pool data didn't load.")),
    );
  }, [attempt]);

  return (
    <>
      <SectionHead id="timing" title="Timing" />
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
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4" data-testid="timing">
          {[...WINDOWS, ...RULES].map(({ label }) => {
            const row = rows?.find((x) => x.label === label) ?? null;
            const r = { label };
            const rule = RULES.some((x) => x.label === label);
            return (
              <Card key={r.label} className={rule ? "border-accent-line" : ""}>
                <p className="text-sm font-medium">{r.label}</p>
                <p className="num mt-3 text-4xl font-medium tracking-tight">
                  {row ? pct(row.alone, row.considered) : "…"}
                </p>
                <p className="mt-1 text-sm text-dim">linked</p>
                <dl className="mt-4 grid gap-1.5 text-sm">
                  <div className="flex justify-between gap-3">
                    <dt className="text-dim">Crowd</dt>
                    <dd className="font-mono">{row ? num(row.median) : "…"}</dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-dim">Same size</dt>
                    <dd className="font-mono">{row ? num(row.medianSameSize) : "…"}</dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-dim">Deposits</dt>
                    <dd className="font-mono">{row ? row.considered : "…"}</dd>
                  </div>
                  {rule && (
                    <div className="flex justify-between gap-3">
                      <dt className="text-dim">Wait</dt>
                      <dd className="font-mono">
                        {row?.medianWaitSeconds !== undefined
                          ? duration(row.medianWaitSeconds)
                          : "…"}
                      </dd>
                    </div>
                  )}
                </dl>
              </Card>
            );
          })}
        </div>
      )}
    </>
  );
}
