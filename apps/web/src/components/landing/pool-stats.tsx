"use client";

import { useEffect, useState } from "react";
import { network } from "@/lib/network";
import { usePoolNumbers, type AssetStats } from "@/lib/pool-stats";
import { relayerFeeBps } from "@/lib/relayer-details";

/** The BNB pool's live numbers, for the landing page. Null until they load. */
export function usePoolStats(): AssetStats | null {
  return usePoolNumbers()?.bnb ?? null;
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
