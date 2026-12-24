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
import { duration, fmtBnb, fmtPpUsdt, utcTime } from "@/lib/format";
import { network } from "@/lib/network";

/** The window the pool section counts deposits over, and the wait estimate's pace. */
const WINDOW_DAYS = 30;

/** The amounts the By amount table shows: 0.02, 0.05 and 0.1 BNB. */
const SIZES = [2n * 10n ** 16n, 5n * 10n ** 16n, 10n ** 17n];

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

  const days: DayCount[] = Array.from({ length: WINDOW_DAYS }, (_, i) => {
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
                label={`Last ${String(WINDOW_DAYS)} days`}
                value={a ? days.reduce((s, d) => s + d.count, 0) : "…"}
                sub={a ? `${rate.toFixed(2)} a day` : undefined}
              />
            </Card>
            <Card>
              <Stat
                label="Smallest deposit waits"
                value={a ? (wait === null ? "quiet pool" : `~${duration(wait)}`) : "…"}
                sub={`${String(ANONYMITY_GATE_DEFAULTS.minLaterDeposits)} later deposits + ${String(ANONYMITY_GATE_DEFAULTS.minAgeSeconds / 3600)} h. Larger ones wait longer.`}
              />
            </Card>
            <Card>
              <Stat
                label="Snapshot"
                value={a ? `#${a.snapshotBlock.toString()}` : "…"}
                sub={a ? utcTime(a.generatedAt) : undefined}
              />
            </Card>
          </div>
          {token === "BNB" && (
            <Card>
              <p className="eyebrow mb-1">By amount</p>
              <p className="mb-4 text-sm text-dim">
                The wait counts only later deposits at least as large as yours, so a larger amount
                waits longer and hides among fewer. Deposits a ragequit has named are left out.
              </p>
              <div className="overflow-x-auto">
                <table className="w-full text-sm" data-testid="by-amount">
                  <thead>
                    <tr className="text-left font-mono text-[0.7rem] tracking-wider text-faint uppercase">
                      <th className="py-2 font-normal">Amount</th>
                      <th className="py-2 font-normal">Deposits this size or more</th>
                      <th className="py-2 font-normal">In the last {WINDOW_DAYS} days</th>
                      <th className="py-2 font-normal">New deposit waits</th>
                    </tr>
                  </thead>
                  <tbody>
                    {SIZES.map((wei) => {
                      const kept = same.filter((d) => d.exited !== true && d.value >= wei);
                      const recent = kept.filter(
                        (d) => d.timestamp > now - WINDOW_DAYS * 86_400,
                      ).length;
                      const w = estimateGateWait(fresh, recent / WINDOW_DAYS);
                      return (
                        <tr key={wei.toString()} className="border-t border-line">
                          <td className="py-2 font-mono">{fmtBnb(wei, 2)}</td>
                          <td className="py-2 font-mono">{a ? kept.length : "…"}</td>
                          <td className="py-2 font-mono">{a ? recent : "…"}</td>
                          <td className="py-2 font-mono">
                            {a ? (w === null ? "quiet pool" : `~${duration(w)}`) : "…"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
          <Card>
            <p className="eyebrow mb-4">Per day · {WINDOW_DAYS} days</p>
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
