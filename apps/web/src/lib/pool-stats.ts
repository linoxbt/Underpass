"use client";

import { parsePoolSizes, type PoolSizes } from "@underpass/core";
import { useEffect, useState } from "react";
import { network } from "./network";

export type AssetStats = {
  total: number;
  month: number;
  rate: number;
  gateWait: number | null;
  /** Deposits by size; null from a server that doesn't send them yet. */
  sizes: PoolSizes | null;
};
export type PoolNumbers = { bnb: AssetStats; ppUsdt: AssetStats | null };

function isStats(v: unknown): v is AssetStats {
  const s = v as Partial<AssetStats> | null;
  return (
    typeof s?.total === "number" &&
    typeof s.month === "number" &&
    typeof s.rate === "number" &&
    (s.gateWait === null || typeof s.gateWait === "number" || s.gateWait === undefined)
  );
}

/** Reads /api/pool/stats: BNB at the top level, ppUSDT under `ppUsdt`. Null if it is malformed. */
export function parsePoolNumbers(v: unknown): PoolNumbers | null {
  if (!isStats(v)) return null;
  const pp = (v as { ppUsdt?: unknown }).ppUsdt;
  const pick = (s: AssetStats): AssetStats => ({
    total: s.total,
    month: s.month,
    rate: s.rate,
    gateWait: s.gateWait ?? null,
    sizes: parsePoolSizes(s.sizes),
  });
  return { bnb: pick(v), ppUsdt: isStats(pp) ? pick(pp) : null };
}

let shared: Promise<PoolNumbers | null> | null = null;

/** One fetch per page load: the numbers are cached for 15 minutes on the CDN anyway. */
function loadPoolNumbers(): Promise<PoolNumbers | null> {
  shared ??= fetch("/api/pool/stats", { signal: AbortSignal.timeout(30_000) })
    .then((r) => (r.ok ? r.json() : null))
    .then(parsePoolNumbers)
    .catch(() => {
      shared = null;
      return null;
    });
  return shared;
}

/**
 * Live pool numbers from this site's cached /api/pool/stats (built from the ASP's public
 * snapshot), so pages don't download the whole snapshot. Null until they load.
 */
export function usePoolNumbers(): PoolNumbers | null {
  const [n, setN] = useState<PoolNumbers | null>(null);
  useEffect(() => {
    if (!network.privacyPools) return;
    let live = true;
    void loadPoolNumbers().then((v) => live && v && setN(v));
    return () => {
      live = false;
    };
  }, []);
  return n;
}
