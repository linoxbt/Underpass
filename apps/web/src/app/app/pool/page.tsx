"use client";

import {
  ANONYMITY_GATE_DEFAULTS,
  depositRatePerDay,
  estimateGateWait,
  evaluateGate,
} from "@underpass/core";
import { useEffect, useState } from "react";
import { DepositChart, type DayCount } from "@/components/app/deposit-chart";
import { Card, Notice, PageHead, Stat } from "@/components/app/ui";
import { loadPoolActivity, type PoolActivity } from "@/lib/asp";
import { duration, fmtBnb } from "@/lib/format";
import { network } from "@/lib/network";

export default function PoolPage() {
  const [loaded, setLoaded] = useState<{ a: PoolActivity; now: number } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!network.privacyPools) return;
    loadPoolActivity().then(
      (a) => setLoaded({ a, now: Math.floor(Date.now() / 1000) }),
      (e: unknown) => setErr(e instanceof Error ? e.message : String(e)),
    );
  }, []);

  const asset = network.privacyPools?.nativeAsset.toLowerCase() ?? "";
  const a = loaded?.a ?? null;
  const now = loaded?.now ?? 0;
  const bnb = a?.deposits.filter((d) => d.asset.toLowerCase() === asset) ?? [];
  const rate = a ? depositRatePerDay(a.deposits, asset, now) : 0;
  const fresh = evaluateGate(now, 0, now, ANONYMITY_GATE_DEFAULTS);
  const wait = estimateGateWait(fresh, rate);
  const total = bnb.reduce((s, d) => s + d.value, 0n);

  const days: DayCount[] = Array.from({ length: 30 }, (_, i) => {
    const start = now - (29 - i) * 86_400;
    const day = new Date(start * 1000).toISOString().slice(0, 10);
    return {
      day,
      count: bnb.filter((d) => new Date(d.timestamp * 1000).toISOString().slice(0, 10) === day)
        .length,
    };
  });

  return (
    <>
      <PageHead title="Pool" />
      {!network.privacyPools ? (
        <Notice tone="warn">{network.unavailable.privacyPools}</Notice>
      ) : err ? (
        <Notice tone="bad">{err}</Notice>
      ) : (
        <div className="grid gap-6">
          <div className="grid grid-cols-2 gap-6 lg:grid-cols-4">
            <Card>
              <Stat
                label="Deposits"
                value={a ? bnb.length : "…"}
                sub={a ? fmtBnb(total, 2) : undefined}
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
                label="New deposit waits"
                value={a ? (wait === null ? "quiet pool" : `~${duration(wait)}`) : "…"}
                sub={`${String(ANONYMITY_GATE_DEFAULTS.minLaterDeposits)} later deposits + 24 h`}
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
