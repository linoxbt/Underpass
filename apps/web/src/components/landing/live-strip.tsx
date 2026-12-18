"use client";

import { depositRatePerDay } from "@underpass/core";
import { useEffect, useState } from "react";
import { loadPoolActivity } from "@/lib/asp";
import { network } from "@/lib/network";

type Stats = { total: number; month: number; rate: number };

/** Live numbers from the ASP's public snapshot; null until they load (or if they fail). */
export function usePoolStats(): Stats | null {
  const [stats, setStats] = useState<Stats | null>(null);
  useEffect(() => {
    const pools = network.privacyPools;
    if (!pools) return;
    const asset = pools.nativeAsset.toLowerCase();
    loadPoolActivity()
      .then((a) => {
        const now = Math.floor(Date.now() / 1000);
        const bnb = a.deposits.filter((d) => d.asset.toLowerCase() === asset);
        setStats({
          total: bnb.length,
          month: bnb.filter((d) => d.timestamp > now - 30 * 86_400).length,
          rate: depositRatePerDay(a.deposits, asset, now),
        });
      })
      .catch(() => undefined);
  }, []);
  return stats;
}

/** A one-line live count for the hero. */
export function LiveCount() {
  const stats = usePoolStats();
  return (
    <span className="flex items-center gap-2">
      <span className="size-1.5 animate-pulse rounded-full bg-shield-light" />
      {stats ? `${String(stats.total)} deposits in the BNB pool` : "BNB pool · live"}
    </span>
  );
}

export function LiveStrip() {
  const stats = usePoolStats();

  const items = [
    { k: "BNB pool deposits", v: stats ? String(stats.total) : "—", live: true },
    { k: "Last 30 days", v: stats ? String(stats.month) : "—", live: true },
    { k: "Anonymity gate", v: "5 deposits + 24 h", live: false },
    { k: "Swap confidentiality", v: "advanced", live: false },
  ];
  return (
    <div className="glass grid grid-cols-2 overflow-hidden rounded-2xl md:grid-cols-4">
      {items.map((i, n) => (
        <div
          key={i.k}
          className={`px-6 py-6 ${n > 0 ? "md:border-l" : ""} ${n % 2 === 1 ? "border-l" : ""} border-line ${n > 1 ? "border-t md:border-t-0" : ""}`}
        >
          <p className="eyebrow flex items-center gap-2">
            {i.live && <span className="size-1.5 animate-pulse rounded-full bg-shield-light" />}
            {i.k}
          </p>
          <p className="mt-2 font-display text-3xl tracking-tight">{i.v}</p>
        </div>
      ))}
    </div>
  );
}
