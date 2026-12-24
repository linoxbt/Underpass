"use client";

import {
  ANONYMITY_GATE_DEFAULTS,
  depositRatePerDay,
  estimateGateWait,
  evaluateGate,
} from "@underpass/core";
import { useEffect, useState } from "react";
import { DepositChart, type DayCount } from "@/components/app/deposit-chart";
import { Card, ErrorNotice, Notice, SectionHead, Stat } from "@/components/app/ui";
import { loadPoolActivity, type PoolActivity } from "@/lib/asp";
import { duration, fmtBnb, fmtPpUsdt } from "@/lib/format";
import { network } from "@/lib/network";

export function PoolSection() {
  const [loaded, setLoaded] = useState<{ a: PoolActivity; now: number } | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!network.privacyPools) return;
    loadPoolActivity().then(
      (a) => {
        setErr(null);
        setLoaded({ a, now: Math.floor(Date.now() / 1000) });
      },
      (e: unknown) => setErr(e ?? new Error("The pool data didn't load.")),
    );
  }, [attempt]);

  const [token, setToken] = useState<"BNB" | "ppUSDT">("BNB");
  const ppUsdt = network.privacyPools?.ppUsdt ?? null;
  const asset = (
    token === "ppUSDT" && ppUsdt ? ppUsdt : (network.privacyPools?.nativeAsset ?? "")
  ).toLowerCase();
  const a = loaded?.a ?? null;
  const now = loaded?.now ?? 0;
  const same = a?.deposits.filter((d) => d.asset.toLowerCase() === asset) ?? [];
  const rate = a ? depositRatePerDay(a.deposits, asset, now) : 0;
  const fresh = evaluateGate(now, 0, now, ANONYMITY_GATE_DEFAULTS);
  const wait = estimateGateWait(fresh, rate);
  const total = same.reduce((s, d) => s + d.value, 0n);

  const days: DayCount[] = Array.from({ length: 30 }, (_, i) => {
    const start = now - (29 - i) * 86_400;
    const day = new Date(start * 1000).toISOString().slice(0, 10);
    return {
      day,
      count: same.filter((d) => new Date(d.timestamp * 1000).toISOString().slice(0, 10) === day)
        .length,
    };
  });

  return (
    <>
      <SectionHead
        id="pool"
        title="Pool"
        aside={
          ppUsdt && (
            <div role="group" aria-label="Asset" className="flex gap-1">
              {(["BNB", "ppUSDT"] as const).map((tk) => (
                <button
                  key={tk}
                  type="button"
                  aria-pressed={tk === token}
                  onClick={() => setToken(tk)}
                  className={`rounded-full border px-3 py-1 font-mono text-[0.72rem] tracking-wider transition-colors ${tk === token ? "border-line-strong text-fg" : "border-transparent text-faint hover:text-dim"}`}
                >
                  {tk}
                </button>
              ))}
            </div>
          )
        }
      />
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
        <div className="grid gap-6">
          <div className="grid grid-cols-2 gap-6 lg:grid-cols-4">
            <Card>
              <Stat
                label="Deposits"
                value={a ? same.length : "…"}
                sub={a ? (token === "BNB" ? fmtBnb(total, 2) : fmtPpUsdt(total, 0)) : undefined}
              />
            </Card>
            <Card>
              <Stat
                label="Last 30 days"
                value={a ? days.reduce((s, d) => s + d.count, 0) : "…"}
                sub={a ? `${rate.toFixed(2)} a day` : undefined}
              />
            </Card>
            <Card>
              <Stat
                label="Smallest deposit waits"
                value={a ? (wait === null ? "quiet pool" : `~${duration(wait)}`) : "…"}
                sub={`${String(ANONYMITY_GATE_DEFAULTS.minLaterDeposits)} later deposits + 24 h. Larger ones wait longer.`}
              />
            </Card>
            <Card>
              <Stat
                label="Snapshot"
                value={a ? `#${a.snapshotBlock.toString()}` : "…"}
                sub={a ? new Date(a.generatedAt).toLocaleString() : undefined}
              />
            </Card>
          </div>
          <Card>
            <p className="eyebrow mb-4">Per day · 30 days</p>
            {a ? (
              <DepositChart data={days} />
            ) : (
              <div className="h-48 animate-pulse rounded-xl bg-fg/[0.03]" />
            )}
          </Card>
        </div>
      )}
    </>
  );
}
