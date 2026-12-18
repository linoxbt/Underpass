"use client";

import { useEffect, useState } from "react";
import { network } from "@/lib/network";
import { relayerFeeBps } from "@/lib/relayer-details";

type Stats = { total: number; month: number; rate: number };

function isStats(v: unknown): v is Stats {
  const s = v as Partial<Stats> | null;
  return typeof s?.total === "number" && typeof s.month === "number" && typeof s.rate === "number";
}

/**
 * Live pool numbers from this site's cached /api/pool/stats (built from the ASP's public
 * snapshot), so the landing page doesn't download the whole snapshot. Null until they load.
 */
export function usePoolStats(): Stats | null {
  const [stats, setStats] = useState<Stats | null>(null);
  useEffect(() => {
    if (!network.privacyPools) return;
    fetch("/api/pool/stats", { signal: AbortSignal.timeout(30_000) })
      .then((r) => (r.ok ? r.json() : null))
      .then((v: unknown) => isStats(v) && setStats(v))
      .catch(() => undefined);
  }, []);
  return stats;
}

/** The relayer's live fee as a percentage string, or the given fallback until it loads. */
export function useRelayerFee(fallback: string): string {
  const [fee, setFee] = useState(fallback);
  useEffect(() => {
    if (!network.privacyPools) return;
    relayerFeeBps()
      .then((bps) => bps !== null && setFee(`${(bps / 100).toFixed(2)}%`))
      .catch(() => undefined);
  }, []);
  return fee;
}

/** The live relayer fee, for server-rendered landing copy. */
export function RelayerFee({ fallback = "0.10%" }: { fallback?: string }) {
  return <>{useRelayerFee(fallback)}</>;
}
