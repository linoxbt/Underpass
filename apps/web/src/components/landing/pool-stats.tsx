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
